import { afterEach, describe, expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { cut } from "../../describe"
import { removeTempDirs } from "../../engine/engine.testing"
import { planCheck } from "../check"
import { enginePaths } from "../../engine/state"
import type { JsonValue } from "../../errors"
import {
  DESKTOP,
  PHONE,
  accessibilityResult,
  checkArgs,
  checkStepResults,
  checked,
  loadReplies,
  loadReply,
  overflowResult,
  stepError,
} from "../check.testing"
import { MAX_EXCERPT } from "../limits"
import { loaderSetup } from "../load.testing"
import type { DriverStepResult } from "../protocol"
import { PAGE_CHECKS } from "../schemas"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const
const FINDING = { ...LOAD, check: "accessibility" } as const

/** A violation as the step gives it, changed by the patch. */
function violation(patch: Record<string, JsonValue> = {}): Record<string, JsonValue> {
  return { id: "image-alt", impact: "critical", nodes: 1, target: "#logo", html: '<img id="logo">', ...patch }
}

function withRules(n: number, step: DriverStepResult) {
  return loadReply(n, { steps: checkStepResults({ accessibility: step }) })
}

describe("the accessibility check's step", () => {
  test("comes before the focus walk, names the rules and carries its argument, and the request carries the rules once", async () => {
    const setup = await loaderSetup()
    await checked(
      loadReplies(2, () => ({})),
      checkArgs({ viewports: [DESKTOP, PHONE] }),
      setup,
    )
    const { loads, sources } = await setup.host.request()
    expect(sources).toEqual({ rules: "/* rules */" })
    for (const { steps } of loads) {
      expect(steps.at(-2)).toMatchObject({
        kind: "evaluate",
        source: "rules",
        arg: { tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"], max: 100 },
      })
      expect(steps.filter((step) => step.kind === "evaluate" && step.source !== undefined)).toHaveLength(1)
    }
  })

  test("is named once in the request, whatever the number of loads", () => {
    const { request } = planCheck(
      checkArgs({ viewports: [DESKTOP, PHONE], color_schemes: ["light", "dark"] }),
      undefined,
    )
    expect(request.loads).toHaveLength(4)
    expect(request.sources).toEqual(["rules"])
  })

  test("is a function that takes the argument and the function that runs the rules", async () => {
    const setup = await loaderSetup()
    await checked([loadReply(1)], checkArgs(), setup)
    const step = (await setup.host.request()).loads[0]!.steps.at(-2)!
    if (step.kind !== "evaluate") throw new Error(`Unexpected ${step.kind} step`)
    const script = new Function("return (" + step.script + ")")()
    expect(typeof script).toBe("function")
    expect(script.length).toBe(2)
    expect(script.constructor.name).toBe("AsyncFunction")
  })

  test("fails the call as the loader does, and starts nothing, when the engine's rules script is empty", async () => {
    const setup = await loaderSetup()
    await writeFile(enginePaths(setup.stateDir).rulesScript, "")
    await expect(checked([loadReply(1)], checkArgs(), setup)).rejects.toMatchObject({ code: "upstream_error" })
    expect(await setup.host.calls()).toBe(0)
  })
})

describe("the accessibility findings", () => {
  test("are one for each rule, in the order the rules gave them, with the rule's id, the first element and how many", async () => {
    const result = await checked([
      withRules(
        1,
        accessibilityResult({
          violations: [
            violation(),
            violation({ id: "button-name", nodes: 2, target: "form > button", html: "<button>" }),
            violation({ id: "color-contrast", impact: "serious", nodes: 7, target: "#host >>> p", html: "<p>" }),
          ],
        }),
      ),
    ])
    expect(result.findings).toEqual([
      { ...FINDING, rule: "image-alt", severity: "fail", selector: "#logo", excerpt: '<img id="logo">' },
      { ...FINDING, rule: "button-name", severity: "fail", selector: "form > button", excerpt: "<button>", count: 2 },
      { ...FINDING, rule: "color-contrast", severity: "fail", selector: "#host >>> p", excerpt: "<p>", count: 7 },
    ])
    expect(result.checks).toContain("accessibility")
    expect(result.counts.accessibility).toEqual({ fail: 3, warn: 0 })
    expect(result.not_run).toEqual([])
  })

  test.each<[string | null, "fail" | "warn"]>([
    ["critical", "fail"],
    ["serious", "fail"],
    ["moderate", "warn"],
    ["minor", "warn"],
    [null, "warn"],
  ])("of impact %p have the severity %s", async (impact, severity) => {
    const result = await checked([withRules(1, accessibilityResult({ violations: [violation({ impact })] }))])
    expect(result.findings.map((finding) => finding.severity)).toEqual([severity])
  })

  test("put failures before warnings, and count each", async () => {
    const result = await checked([
      withRules(
        1,
        accessibilityResult({
          violations: [violation({ id: "meta-viewport", impact: "moderate" }), violation({ id: "label" })],
        }),
      ),
    ])
    expect(result.findings.map(({ rule, severity }) => [rule, severity])).toEqual([
      ["label", "fail"],
      ["meta-viewport", "warn"],
    ])
    expect(result.counts.accessibility).toEqual({ fail: 1, warn: 1 })
  })

  test("name no count for one element, and no selector for a target that is empty", async () => {
    const result = await checked([withRules(1, accessibilityResult({ violations: [violation({ target: "" })] }))])
    expect(result.findings).toEqual([{ ...FINDING, rule: "image-alt", severity: "fail", excerpt: '<img id="logo">' }])
  })

  test("cut the selector and the markup separately to excerpts", async () => {
    const target = `#${"猫".repeat(MAX_EXCERPT)}`
    const html = `<img alt="${"😀".repeat(MAX_EXCERPT)}">`
    const result = await checked([withRules(1, accessibilityResult({ violations: [violation({ target, html })] }))])
    expect(result.findings).toEqual([
      {
        ...FINDING,
        rule: "image-alt",
        severity: "fail",
        selector: cut(target, MAX_EXCERPT),
        excerpt: cut(html, MAX_EXCERPT),
      },
    ])
  })

  test("count the rules the step left out as failures that were found, and say so in cut", async () => {
    const result = await checked([withRules(1, accessibilityResult({ violations: [violation()], violationsMore: 4 }))])
    expect(result.findings).toHaveLength(1)
    expect(result.counts.accessibility).toEqual({ fail: 5, warn: 0 })
    expect(result.cut).toEqual({ findings: 4 })
  })
})

describe("what the accessibility rules could not decide", () => {
  test("is a not_run entry for each rule, with the rule and how many elements, and the check still ran", async () => {
    const result = await checked([
      withRules(
        1,
        accessibilityResult({
          incomplete: [
            { id: "color-contrast", nodes: 1 },
            { id: "video-caption", nodes: 3 },
          ],
        }),
      ),
    ])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "accessibility", reason: "undecided", rule: "color-contrast", detail: "1 element" },
      { ...LOAD, check: "accessibility", reason: "undecided", rule: "video-caption", detail: "3 elements" },
    ])
    expect(result.checks).toContain("accessibility")
    expect(result.findings).toEqual([])
    expect(result.counts.accessibility).toEqual({ fail: 0, warn: 0 })
  })

  test.each([
    [1, "1 more rule"],
    [3, "3 more rules"],
  ])("adds one entry for the rules the step left out, with no rule: %d", async (more, detail) => {
    const result = await checked([
      withRules(1, accessibilityResult({ incomplete: [{ id: "color-contrast", nodes: 2 }], incompleteMore: more })),
    ])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "accessibility", reason: "undecided", rule: "color-contrast", detail: "2 elements" },
      { ...LOAD, check: "accessibility", reason: "undecided", detail },
    ])
  })

  test.each([
    [1, "1 element still in a transition"],
    [3, "3 elements still in a transition"],
  ])(
    "give contrast as undecided for the elements still in a transition, with no violation: %d",
    async (unsettled, detail) => {
      const result = await checked([withRules(1, accessibilityResult({ unsettled }))])
      expect(result.not_run).toEqual([
        { ...LOAD, check: "accessibility", reason: "undecided", rule: "color-contrast", detail },
      ])
      expect(result.checks).toContain("accessibility")
      expect(result.findings).toEqual([])
    },
  )

  test("merge the elements in a transition with the contrast nodes the rules left undecided, and keep the other rules", async () => {
    const result = await checked([
      withRules(
        1,
        accessibilityResult({
          incomplete: [
            { id: "video-caption", nodes: 3 },
            { id: "color-contrast", nodes: 2 },
          ],
          incompleteMore: 1,
          unsettled: 4,
        }),
      ),
    ])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "accessibility", reason: "undecided", rule: "video-caption", detail: "3 elements" },
      {
        ...LOAD,
        check: "accessibility",
        reason: "undecided",
        rule: "color-contrast",
        detail: "2 elements undecided by the rules; 4 elements still in a transition",
      },
      { ...LOAD, check: "accessibility", reason: "undecided", detail: "1 more rule" },
    ])
  })

  test("name the elements in a transition before the entry for the rules left out, and keep the violations", async () => {
    const result = await checked([
      withRules(
        1,
        accessibilityResult({
          violations: [violation({ id: "color-contrast", impact: "serious", nodes: 2 })],
          incomplete: [{ id: "video-caption", nodes: 1 }],
          incompleteMore: 2,
          unsettled: 1,
        }),
      ),
    ])
    expect(result.findings.map(({ rule, count }) => [rule, count])).toEqual([["color-contrast", 2]])
    expect(result.not_run.map(({ rule, detail }) => [rule, detail])).toEqual([
      ["video-caption", "1 element"],
      ["color-contrast", "1 element still in a transition"],
      [undefined, "2 more rules"],
    ])
  })

  test("come after the entries of the checks before it and before those of the checks after it, in the checks' order", async () => {
    const result = await checked([
      loadReply(1, {
        steps: checkStepResults({
          frames: { ok: true, kind: "evaluate", value: { frames: 2 } },
          overflow: stepError("overflow stopped"),
          accessibility: accessibilityResult({ incomplete: [{ id: "color-contrast", nodes: 1 }] }),
          images: stepError("images stopped"),
        }),
      }),
    ])
    expect(result.not_run.map(({ check, reason, rule }) => [check, reason, rule])).toEqual([
      [undefined, "frames_not_checked", undefined],
      ["overflow", "check_failed", undefined],
      ["accessibility", "undecided", "color-contrast"],
      ["images", "check_failed", undefined],
    ])
  })
})

describe("an accessibility step that did not give the rules' result", () => {
  test("is a check that did not run, with its error cut, and the other checks still count", async () => {
    const error = "error ".repeat(MAX_EXCERPT)
    const result = await checked([withRules(1, stepError(error))])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "accessibility", reason: "check_failed", detail: cut(error, MAX_EXCERPT) },
    ])
    expect(result.checks).toEqual(["overflow", "focus", "errors", "requests", "images"])
    expect(result.counts.accessibility).toBeUndefined()
  })

  test.each<[string, Record<string, JsonValue>]>([
    ["a rule id that is none", { violations: [violation({ id: "Image Alt" })] }],
    ["an empty rule id", { violations: [violation({ id: "" })] }],
    ["a rule id that starts with a digit", { violations: [violation({ id: "1-alt" })] }],
    ["a rule id of 81 characters", { violations: [violation({ id: "a".repeat(81) })] }],
    ["an incomplete rule id that is none", { incomplete: [{ id: "x y", nodes: 1 }] }],
    ["an impact that is none", { violations: [violation({ impact: "severe" })] }],
    ["no impact at all", { violations: [{ id: "label", nodes: 1, target: "", html: "" }] }],
    ["a count that is not whole", { violations: [violation({ nodes: 1.5 })] }],
    ["a negative count", { violations: [violation({ nodes: -1 })] }],
    ["a count of elements in a transition that is not whole", { unsettled: 1.5 }],
    ["a negative count of elements in a transition", { unsettled: -1 }],
    ["a count of elements in a transition that is text", { unsettled: "2" }],
    ["an unknown key of a violation", { violations: [violation({ extra: true })] }],
    ["an unknown key of the value", { added: "page data" }],
    ["too long a target", { violations: [violation({ target: "x".repeat(4_097) })] }],
    ["more violations than asked for", { violations: Array.from({ length: 101 }, () => violation()) }],
    [
      "more incomplete rules than asked for",
      { incomplete: Array.from({ length: 101 }, () => ({ id: "a", nodes: 1 })) },
    ],
  ])("%s is a value the check does not read", async (_name, patch) => {
    const result = await checked(
      [withRules(1, accessibilityResult(patch)), loadReply(2)],
      checkArgs({ viewports: [DESKTOP, PHONE] }),
    )
    expect(result.not_run).toEqual([
      {
        ...LOAD,
        check: "accessibility",
        reason: "check_failed",
        detail: "The page gave what the check does not read.",
      },
    ])
    expect(result.checks).toEqual([...PAGE_CHECKS])
    expect(result.findings).toEqual([])
  })

  test("leaves the other checks of the load as they were", async () => {
    const result = await checked([
      loadReply(1, {
        steps: checkStepResults({
          overflow: overflowResult({ layoutWidth: 1280, contentWidth: 1300 }),
          accessibility: stepError("The rules did not load."),
        }),
      }),
    ])
    expect(result.findings.map(({ check }) => check)).toEqual(["overflow"])
    expect(result.not_run.map(({ check, detail }) => [check, detail])).toEqual([
      ["accessibility", "The rules did not load."],
    ])
  })
})
