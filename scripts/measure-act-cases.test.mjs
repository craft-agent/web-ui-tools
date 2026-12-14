import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import {
  TAGS,
  answerOfEntry,
  answerOfPlain,
  answerOfReport,
  asksRefresh,
  coverageOf,
  differs,
  outcomeOf,
} from "./measure-act-cases.mjs"

const SOURCE = new URL("../src/core/page/checks/accessibility.ts", import.meta.url)

test("TAGS is the list the check runs", () => {
  const literal = /const TAGS = (\[[^\]]*\])/.exec(readFileSync(SOURCE, "utf8"))[1]
  expect(JSON.parse(literal)).toEqual(TAGS)
})

describe("coverageOf", () => {
  const testcases = [
    { ruleId: "bbb", ruleName: "B", testcaseId: "b1", approved: true },
    { ruleId: "aaa", ruleName: "A", testcaseId: "a1" },
    { ruleId: "aaa", ruleName: "A", testcaseId: "a2" },
    { ruleId: "ccc", ruleName: "C", testcaseId: "c1" },
    { ruleId: "ddd", ruleName: "D", testcaseId: "d1" },
    { ruleId: "ddd", ruleName: "D", testcaseId: "d2" },
  ]
  const rules = [
    { ruleId: "r-two", tags: ["wcag2a"], actIds: ["bbb", "aaa"] },
    { ruleId: "r-one", tags: ["wcag21aa", "x"], actIds: ["aaa"] },
    { ruleId: "r-best", tags: ["best-practice"], actIds: ["aaa", "ccc", "zzz"] },
    { ruleId: "r-none", tags: ["wcag2a"] },
    { ruleId: "r-empty", tags: ["wcag2a"], actIds: [] },
    { ruleId: "r-old", tags: ["wcag2a", "deprecated"], actIds: ["ddd"] },
    { ruleId: "r-new", tags: ["wcag2aa", "experimental"], actIds: ["ddd"] },
  ]
  const ran = new Set(["r-two", "r-one", "r-none", "r-empty"])
  const coverage = coverageOf(testcases, rules, ran)

  test("covers a rule an in-scope rule names, with the sorted rules and the others apart", () => {
    expect(coverage.covered.map((one) => one.act)).toEqual(["aaa", "bbb"])
    const [first, second] = coverage.covered
    expect(first).toMatchObject({ name: "A", approved: false, rules: ["r-one", "r-two"], outside: ["r-best"] })
    expect(first.cases.map((one) => one.testcaseId)).toEqual(["a1", "a2"])
    expect(second).toMatchObject({ approved: true, rules: ["r-two"], outside: [] })
  })

  test("sorts out the rules that only rules the check does not run name, with why", () => {
    expect(coverage.notRun).toEqual([
      { act: "ccc", name: "C", approved: false, rules: [{ id: "r-best", why: "other tags" }], cases: 1 },
      {
        act: "ddd",
        name: "D",
        approved: false,
        rules: [
          { id: "r-new", why: "experimental" },
          { id: "r-old", why: "deprecated" },
        ],
        cases: 2,
      },
    ])
  })

  test("sorts out the rules no rule names, and the ids the corpus lacks", () => {
    expect(coverageOf(testcases, rules.slice(0, 2), ran).unmapped.map((one) => one.act)).toEqual(["ccc", "ddd"])
    expect(coverage.unmapped).toEqual([])
    expect(coverage.gone).toEqual(["zzz"])
  })

  test("lists the rules that have a tag and do not run", () => {
    expect(coverage.tagged).toEqual([
      { id: "r-new", why: "experimental" },
      { id: "r-old", why: "deprecated" },
    ])
  })

  test("takes the ids that ran as an array too", () => {
    expect(coverageOf(testcases, rules, ["r-old"]).covered.map((one) => one.act)).toEqual(["ddd"])
  })
})

describe("outcomeOf", () => {
  const answer = (ran, reported, undecided) => ({ ran, reported, undecided })
  test.each([
    ["failed", answer(false, ["a"], []), "not_run"],
    ["failed", answer(true, ["a"], ["b"]), "found"],
    ["failed", answer(true, [], ["b"]), "undecided"],
    ["failed", answer(true, [], []), "missed"],
    ["passed", answer(false, [], []), "not_run"],
    ["passed", answer(true, ["a"], ["b"]), "reported"],
    ["passed", answer(true, [], ["b"]), "undecided"],
    ["passed", answer(true, [], []), "clean"],
    ["inapplicable", answer(true, ["a"], []), "reported"],
    ["inapplicable", answer(true, [], []), "clean"],
  ])("%s with %j is %s", (expected, given, outcome) => {
    expect(outcomeOf(expected, given)).toBe(outcome)
  })
})

describe("answerOfReport", () => {
  const mapped = ["image-alt", "role-img-alt"]
  const finding = (rule, page = "t0", check = "accessibility") => ({ check, rule, page, severity: "fail" })
  const undecided = (rule, page = "t0", check = "accessibility") => ({ check, rule, page, reason: "undecided" })

  test("keeps the mapped rules and records the others", () => {
    const result = {
      findings: [finding("role-img-alt"), finding("color-contrast"), finding("image-alt"), finding("image-alt")],
      not_run: [
        undecided("image-alt"),
        undecided("label"),
        { check: "accessibility", reason: "undecided", page: "t0" },
      ],
    }
    expect(answerOfReport(result, "t0", mapped)).toEqual({
      ran: true,
      reported: ["image-alt", "role-img-alt"],
      undecided: ["image-alt"],
      frames: false,
      other: ["color-contrast"],
    })
  })

  test("ignores other pages and other checks", () => {
    const result = {
      findings: [finding("image-alt", "t1"), finding("image-alt", "t0", "focus")],
      not_run: [undecided("image-alt", "t1")],
    }
    expect(answerOfReport(result, "t0", mapped)).toMatchObject({ ran: true, reported: [], undecided: [] })
  })

  test("a frames entry sets the mark and the check still ran", () => {
    const result = { findings: [], not_run: [{ check: "accessibility", reason: "frames_not_checked", page: "t0" }] }
    expect(answerOfReport(result, "t0", mapped)).toMatchObject({ ran: true, frames: true })
  })

  test("a load that failed, without a check, did not run and says why", () => {
    const result = { findings: [], not_run: [{ reason: "load_failed", page: "t0", detail: "net::ERR" }] }
    expect(answerOfReport(result, "t0", mapped)).toMatchObject({ ran: false, why: "load_failed: net::ERR" })
  })

  test("a failed check of accessibility did not run, and a limit of focus did not matter", () => {
    const failed = { findings: [], not_run: [{ check: "accessibility", reason: "check_failed", page: "t0" }] }
    expect(answerOfReport(failed, "t0", mapped)).toMatchObject({ ran: false, why: "check_failed" })
    const limit = { findings: [], not_run: [{ check: "focus", reason: "stop_limit", page: "t0" }] }
    expect(answerOfReport(limit, "t0", mapped).ran).toBe(true)
  })
})

describe("answerOfEntry", () => {
  test("a failed call, a cut result and a missing entry did not run", () => {
    expect(answerOfEntry({ failed: "x: y" }, "t0", [])).toMatchObject({ ran: false, why: "x: y" })
    expect(answerOfEntry({ result: {}, cut: true }, "t0", [])).toMatchObject({ ran: false, why: "the result was cut" })
    expect(answerOfEntry(undefined, "t0", [])).toMatchObject({ ran: false })
  })

  test("a result is read", () => {
    expect(answerOfEntry({ result: {} }, "t0", [])).toMatchObject({ ran: true })
  })
})

describe("answerOfPlain", () => {
  const mapped = ["image-alt"]
  const url = "http://localhost:1/a.html"

  test("an error did not run, and keeps whether the page left", () => {
    expect(answerOfPlain({ error: "boom", left: true }, url, mapped)).toEqual({
      ran: false,
      why: "boom",
      reported: [],
      undecided: [],
      left: true,
      other: [],
    })
  })

  test("a changed URL did not run", () => {
    const raw = { url: "http://localhost:1/b.html", violations: ["image-alt"], incomplete: [], left: false }
    expect(answerOfPlain(raw, url, mapped)).toMatchObject({ ran: false, reported: [] })
  })

  test("keeps the mapped rules and records the others", () => {
    const raw = { url, violations: ["label", "image-alt"], incomplete: ["image-alt", "list"], left: false }
    expect(answerOfPlain(raw, url, mapped)).toEqual({
      ran: true,
      reported: ["image-alt"],
      undecided: ["image-alt"],
      left: false,
      other: ["label"],
    })
  })
})

describe("asksRefresh", () => {
  test.each([
    ['<meta http-equiv="refresh" content="5">', true],
    ["<META HTTP-EQUIV='Refresh' content=5>", true],
    ["<meta http-equiv=refresh content=5>", true],
    ['<meta content="5" http-equiv="refresh">', true],
    ['<meta http-equiv="content-type" content="text/html">', false],
    ['<meta name="viewport" content="refresh">', false],
    ["<p>refresh</p>", false],
  ])("%s is %p", (markup, asks) => {
    expect(asksRefresh(markup)).toBe(asks)
  })
})

describe("differs", () => {
  const base = { ran: true, reported: ["a"], undecided: [] }
  test("is false for the same answers", () => {
    expect(differs(base, { ...base, left: true })).toBe(false)
  })
  test("is true for another ran, reported or undecided", () => {
    expect(differs(base, { ...base, ran: false })).toBe(true)
    expect(differs(base, { ...base, reported: [] })).toBe(true)
    expect(differs(base, { ...base, undecided: ["a"] })).toBe(true)
  })
})
