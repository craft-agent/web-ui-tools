import { afterEach, describe, expect, test } from "bun:test"
import { cut } from "../../describe"
import { removeTempDirs } from "../../engine/engine.testing"
import type { JsonValue } from "../../errors"
import {
  DESKTOP,
  PHONE,
  accessibilityResult,
  checkArgs,
  checkStepResults,
  checked,
  focusResult,
  loadReplies,
  loadReply,
  stepError,
} from "../check.testing"
import { MAX_EXCERPT } from "../limits"
import { loaderSetup } from "../load.testing"
import type { DriverStepResult } from "../protocol"
import { PAGE_CHECKS } from "../schemas"
import { MAX_MISSING, MAX_PRESSES, MAX_STOPS } from "./focus.script"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const
const FINDING = { ...LOAD, check: "focus", rule: "no_focus_indicator", severity: "fail" } as const

function withWalk(n: number, step: DriverStepResult) {
  return loadReply(n, { steps: checkStepResults({ focus: step }) })
}

/** A walk's step result that failed, as the driver gives it. */
function walkError(error: string): DriverStepResult {
  return { ok: false, kind: "tab", error }
}

/** A walk's step result whose values are as given. */
function walkValues(values: JsonValue[]): DriverStepResult {
  return { ok: true, kind: "tab", values, presses: values.length }
}

describe("the focus check's step", () => {
  test("is the last of a load, a tab step of the walk's press limit, and no other step is one", async () => {
    const setup = await loaderSetup()
    await checked(
      loadReplies(2, () => ({})),
      checkArgs({ viewports: [DESKTOP, PHONE] }),
      setup,
    )
    const { loads } = await setup.host.request()
    for (const { steps } of loads) {
      expect(steps.at(-1)).toMatchObject({ kind: "tab", max: MAX_PRESSES })
      expect(steps.filter((step) => step.kind === "tab")).toHaveLength(1)
    }
    expect(MAX_PRESSES).toBe(120)
  })

  test("is a function that takes no argument and holds the limits the constants give", async () => {
    const setup = await loaderSetup()
    await checked([loadReply(1)], checkArgs(), setup)
    const step = (await setup.host.request()).loads[0]!.steps.at(-1)!
    if (step.kind !== "tab") throw new Error(`Unexpected ${step.kind} step`)
    const script = new Function("return (" + step.script + ")")()
    expect(typeof script).toBe("function")
    expect(script.length).toBe(0)
    expect(script.constructor.name).toBe("Function")
    expect(step.script).toContain(`else if (state.stops >= ${MAX_STOPS}) {`)
    expect(step.script).toContain(`if (end === null && state.presses >= ${MAX_PRESSES}) end = "limit"`)
    expect(step.script).toContain(`state.missing.length < ${MAX_MISSING}`)
    expect([MAX_STOPS, MAX_MISSING]).toEqual([60, 20])
  })

  test("is not run on a load that did not get ready, and then asks for nothing", async () => {
    const result = await checked([loadReply(1, { outcome: "load_failed", detail: "not ready" })])
    expect(result.checks).toEqual(["errors", "requests"])
    expect(result.not_run).toEqual([{ ...LOAD, reason: "load_failed", detail: "not ready" }])
  })
})

describe("the focus findings", () => {
  test("are one for each stop that shows no change, in the order of the walk, with its selector and opening markup", async () => {
    const missing = [
      { selector: "#plain", markup: '<a id="plain" href="#">' },
      { selector: "#host >>> button", markup: "<button>" },
    ]
    const result = await checked([withWalk(1, focusResult({ stops: 9, missing }))])
    expect(result.findings).toEqual(missing.map(({ selector, markup }) => ({ ...FINDING, selector, excerpt: markup })))
    expect(result.checks).toContain("focus")
    expect(result.counts.focus).toEqual({ fail: 2, warn: 0 })
    expect(result.not_run).toEqual([])
  })

  test("count the stops left out of the list, which stay in the counts", async () => {
    const missing = [{ selector: "#plain", markup: "<a>" }]
    const result = await checked([withWalk(1, focusResult({ stops: 40, missing, more: 6 }))])
    expect(result.findings).toHaveLength(1)
    expect(result.counts.focus).toEqual({ fail: 7, warn: 0 })
    expect(result.cut).toEqual({ findings: 6 })
  })

  test("have the selector and the markup cut separately to excerpts", async () => {
    const selector = `#${"猫".repeat(MAX_EXCERPT)}`
    const markup = `<div data-name="${"😀".repeat(MAX_EXCERPT)}">`
    const result = await checked([withWalk(1, focusResult({ stops: 1, missing: [{ selector, markup }] }))])
    expect(result.findings).toEqual([
      { ...FINDING, selector: cut(selector, MAX_EXCERPT), excerpt: cut(markup, MAX_EXCERPT) },
    ])
  })

  test("are found at each load the walk ran in", async () => {
    const missing = [{ selector: "#plain", markup: "<a>" }]
    const result = await checked(
      [withWalk(1, focusResult({ stops: 2, missing })), loadReply(2)],
      checkArgs({ viewports: [DESKTOP, PHONE] }),
    )
    expect(result.findings.map(({ viewport }) => viewport)).toEqual([DESKTOP])
    expect(result.counts.focus).toEqual({ fail: 1, warn: 0 })
  })
})

describe("how a walk ended", () => {
  test("at the limit of stops, with a stop left unvisited, is not_run as stop_limit with the number of stops, and its findings still count", async () => {
    const missing = [{ selector: "#plain", markup: "<a>" }]
    const result = await checked([withWalk(1, focusResult({ end: "limit", stops: MAX_STOPS, missing }))])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "focus", reason: "stop_limit", detail: `The walk ended after ${MAX_STOPS} stops.` },
    ])
    expect(result.findings).toHaveLength(1)
    expect(result.checks).toContain("focus")
  })

  test.each(["left", "wrapped"])("by %s says nothing in not_run", async (end) => {
    const result = await checked([withWalk(1, focusResult({ end, stops: 12 }))])
    expect(result.not_run).toEqual([])
    expect(result.counts.focus).toEqual({ fail: 0, warn: 0 })
  })

  test("is read from the last value, however many presses came before it", async () => {
    const result = await checked([withWalk(1, focusResult({ end: "limit", stops: 5 }, MAX_PRESSES))])
    expect(result.not_run.map(({ reason, detail }) => [reason, detail])).toEqual([
      ["stop_limit", "The walk ended after 5 stops."],
    ])
  })

  test("comes after the entries of the accessibility check and before those of the images, in the checks' order", async () => {
    const result = await checked([
      loadReply(1, {
        steps: checkStepResults({
          accessibility: accessibilityResult({ incomplete: [{ id: "color-contrast", nodes: 1 }] }),
          focus: focusResult({ end: "limit", stops: 3 }),
          images: stepError("images stopped"),
        }),
      }),
    ])
    expect(result.not_run.map(({ check, reason }) => [check, reason])).toEqual([
      ["accessibility", "undecided"],
      ["focus", "stop_limit"],
      ["images", "check_failed"],
    ])
  })
})

describe("a focus step that did not give a walk's result", () => {
  test("is a check that did not run, with its error cut, and the other checks still count", async () => {
    const error = "error ".repeat(MAX_EXCERPT)
    const result = await checked([withWalk(1, walkError(error))])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "focus", reason: "check_failed", detail: cut(error, MAX_EXCERPT) },
    ])
    expect(result.checks).toEqual(["overflow", "accessibility", "errors", "requests", "images"])
    expect(result.counts.focus).toBeUndefined()
  })

  test.each<[string, DriverStepResult]>([
    ["no value at all", walkValues([])],
    ["a last value that is not done", walkValues([{}, {}])],
    [
      "a last value that says it is not done",
      walkValues([{ done: false, end: "left", stops: 0, missing: [], more: 0 }]),
    ],
    ["a last value that is empty", walkValues([{ done: true }])],
    [
      "an evaluate result",
      { ok: true, kind: "evaluate", value: { done: true, end: "left", stops: 0, missing: [], more: 0 } },
    ],
    ["an unknown end", focusResult({ end: "stuck" })],
    ["more stops than the limit", focusResult({ stops: MAX_STOPS + 1 })],
    ["a negative count of stops", focusResult({ stops: -1 })],
    ["a count that is not whole", focusResult({ more: 1.5 })],
    ["an unknown key of the value", focusResult({ added: "page data" })],
    ["an unknown key of a stop", focusResult({ missing: [{ selector: "#a", markup: "<a>", extra: true }] })],
    ["a stop with no markup", focusResult({ missing: [{ selector: "#a" }] })],
    ["a selector that is too long", focusResult({ missing: [{ selector: "x".repeat(4_097), markup: "<a>" }] })],
    [
      "more stops listed than asked for",
      focusResult({ missing: Array.from({ length: MAX_MISSING + 1 }, () => ({ selector: "#a", markup: "<a>" })) }),
    ],
  ])("%s is a value the check does not read", async (_name, step) => {
    const result = await checked([withWalk(1, step), loadReply(2)], checkArgs({ viewports: [DESKTOP, PHONE] }))
    expect(result.not_run).toEqual([
      { ...LOAD, check: "focus", reason: "check_failed", detail: "The page gave what the check does not read." },
    ])
    expect(result.findings).toEqual([])
    expect(result.checks).toEqual([...PAGE_CHECKS])
  })
})
