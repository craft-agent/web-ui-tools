import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import {
  checkArgs,
  checked,
  loadReplies,
  loadReply,
  framesResult,
  overflowResult,
  DESKTOP,
  PHONE,
} from "./check.testing"
import { loaderSetup } from "./load.testing"
import { MAX_STEPS } from "./protocol"

afterEach(removeTempDirs)

describe("the steps of a check call", () => {
  test("runs frames, overflow, images, the accessibility rules and the focus walk in order, with their arguments and no other step", async () => {
    const setup = await loaderSetup()
    await checked(
      loadReplies(2, () => ({})),
      checkArgs({ viewports: [DESKTOP, PHONE] }),
      setup,
    )
    const { loads } = await setup.host.request()
    expect(loads).toHaveLength(2)
    for (const { steps } of loads) {
      expect(steps.length).toBeLessThanOrEqual(MAX_STEPS)
      expect(steps.map((step) => (step.kind === "evaluate" ? step.arg : step.kind))).toEqual([
        undefined,
        { tolerance: 1, max: 10 },
        { max: 50, decodeMs: 2000 },
        { tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"], max: 100 },
        "tab",
      ])
      for (const step of steps) {
        if (step.kind === "screenshot") throw new Error(`Unexpected ${step.kind} step`)
        expect(typeof new Function("return (" + step.script + ")")()).toBe("function")
      }
    }
  })

  test("a missing result counts as a failed step without losing the checks that did run", async () => {
    const result = await checked([loadReply(1, { steps: [framesResult(), overflowResult()] })])
    expect(result.checks).toEqual(["overflow", "errors", "requests"])
    const place = { reason: "check_failed", page: "home", viewport: DESKTOP, color_scheme: "light" } as const
    expect(result.not_run).toEqual([
      { check: "accessibility", ...place, detail: "The step did not run." },
      { check: "focus", ...place, detail: "The step did not run." },
      { check: "images", ...place, detail: "The step did not run." },
    ])
    expect(result.counts.images).toBeUndefined()
  })

  test("a load that did not get ready does not read even the results it got", async () => {
    const loaded = loadReply(1, { steps: [framesResult(1)] })
    const result = await checked([{ ...loaded, outcome: "load_failed", page_errors: ["before the failure"] }])
    expect(result.not_run).toEqual([{ reason: "load_failed", page: "home", viewport: DESKTOP, color_scheme: "light" }])
    expect(result.checks).toEqual(["errors", "requests"])
    expect(result.findings.map(({ rule }) => rule)).toEqual(["page_error", "page_failed"])
  })
})
