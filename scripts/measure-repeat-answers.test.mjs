import { describe, expect, test } from "bun:test"
import { ANSWER_CHECKS, answerOf, compareAnswers, differingChecks } from "./measure-repeat-answers.mjs"

const load = { page: "p0", viewport: "1440x900", scheme: "light" }
const finding = (check, rule, extra = {}) => ({
  check,
  rule,
  severity: "fail",
  ...load,
  color_scheme: "light",
  ...extra,
})
const ranWith = (lines) => ({
  ran: true,
  lines: { ...Object.fromEntries(ANSWER_CHECKS.map((check) => [check, []])), ...lines },
})

describe("answerOf", () => {
  test("sorts the lines of the findings of the load by check, and leaves the findings of other loads out", () => {
    const result = {
      findings: [
        finding("focus", "no_focus_indicator", { selector: "b", excerpt: "<b>", count: 2 }),
        finding("focus", "no_focus_indicator", { selector: "a" }),
        finding("errors", "page_error", { page: "p1" }),
        finding("errors", "page_error", { viewport: "375x812-touch" }),
        finding("accessibility", "image-alt"),
      ],
      not_run: [],
    }
    const answer = answerOf({ result }, load)
    expect(answer.ran).toBe(true)
    expect(answer.lines.focus).toEqual([
      'finding {"rule":"no_focus_indicator","severity":"fail","selector":"a"}',
      'finding {"rule":"no_focus_indicator","severity":"fail","selector":"b","excerpt":"<b>","count":2}',
    ])
    expect(answer.lines.errors).toEqual([])
    expect(answer.lines.accessibility).toHaveLength(1)
  })

  test("takes an entry of not_run without a check as the check `load`, and drops what names the load and the check", () => {
    const result = {
      findings: [],
      not_run: [
        { reason: "load_failed", page: "p0", viewport: "1440x900", color_scheme: "light", detail: "boom" },
        { check: "focus", reason: "stop_limit", rule: "r", page: "p0", viewport: "1440x900", color_scheme: "light" },
        { reason: "load_failed", page: "p0", viewport: "375x812-touch", color_scheme: "light" },
        { reason: "frames_not_checked", page: "p9", viewport: "1440x900", color_scheme: "light" },
        { reason: "time_limit", detail: "whole call" },
      ],
    }
    const { lines } = answerOf({ result }, load)
    expect(lines.load).toEqual([
      'not_run {"detail":"boom","reason":"load_failed"}',
      'not_run {"detail":"whole call","reason":"time_limit"}',
    ])
    expect(lines.focus).toEqual(['not_run {"reason":"stop_limit","rule":"r"}'])
  })

  test("is not run for a call that failed, a result still cut and a page with no entry", () => {
    expect(answerOf({ failed: "no_json: boom" }, load)).toEqual({ ran: false, why: "no_json: boom" })
    expect(answerOf({ result: { findings: [], not_run: [] }, cut: true }, load)).toEqual({
      ran: false,
      why: "the result was cut",
    })
    expect(answerOf(undefined, load)).toEqual({ ran: false, why: "no answer" })
  })
})

describe("compareAnswers", () => {
  const line = (text) => `finding ${text}`

  test("same when every pass that ran gave the same lines, in any order", () => {
    const answers = [
      ranWith({ focus: [line("a"), line("b")] }),
      ranWith({ focus: [line("b"), line("a")] }),
      ranWith({ focus: [line("a"), line("b")] }),
    ]
    const comparison = compareAnswers(answers)
    expect(comparison).toMatchObject({ passes: 3, ran: 3 })
    expect(comparison.checks.focus).toEqual({ outcome: "same", differing: [] })
    expect(differingChecks(comparison)).toEqual([])
  })

  test("differs with each line not every pass holds and how many passes hold it", () => {
    const answers = [
      ranWith({ accessibility: [line("a"), line("b")] }),
      ranWith({ accessibility: [line("a"), line("c")] }),
      ranWith({ accessibility: [line("a"), line("c")] }),
    ]
    const comparison = compareAnswers(answers)
    expect(comparison.checks.accessibility).toEqual({
      outcome: "differs",
      differing: [
        { line: line("b"), held: 1 },
        { line: line("c"), held: 2 },
      ],
    })
    expect(comparison.checks.overflow.outcome).toBe("same")
    expect(differingChecks(comparison)).toEqual(["accessibility"])
  })

  test("a line a pass holds twice differs from one it holds once", () => {
    const comparison = compareAnswers([ranWith({ images: [line("a"), line("a")] }), ranWith({ images: [line("a")] })])
    expect(comparison.checks.images).toEqual({
      outcome: "differs",
      differing: [{ line: `${line("a")} (#2)`, held: 1 }],
    })
  })

  test("a pass that did not run is left out, and fewer than two that ran is not run, never a difference", () => {
    const notRan = { ran: false, why: "no_json: boom" }
    const some = compareAnswers([ranWith({ focus: [line("a")] }), notRan, ranWith({ focus: [] })])
    expect(some).toMatchObject({ passes: 3, ran: 2 })
    expect(some.checks.focus.differing).toEqual([{ line: line("a"), held: 1 }])
    const one = compareAnswers([ranWith({ focus: [line("a")] }), notRan])
    expect(one.checks.focus).toEqual({ outcome: "not_run", differing: [] })
    expect(differingChecks(one)).toEqual([])
    expect(compareAnswers([notRan, notRan]).ran).toBe(0)
  })
})
