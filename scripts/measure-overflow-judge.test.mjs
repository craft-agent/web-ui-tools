import { describe, expect, test } from "bun:test"
import {
  DOES,
  OUTCOME,
  RELATION,
  RULE,
  checkSideOf,
  doesOf,
  labelNameOf,
  loadRecord,
  outcomeOf,
  relationOf,
  reportedOn,
  resolved,
  selectorAnswer,
  wordOf,
} from "./measure-overflow-judge.mjs"

const WINDOW = "1440x900"
const TOUCH = "375x812-touch"

const finding = (rule, selector, extra = {}) => ({
  check: "overflow",
  rule,
  page: "p0",
  viewport: TOUCH,
  selector,
  ...extra,
})
const entryOf = (findings, not_run = []) => ({ result: { findings, not_run } })
const ran = (extra = {}) => ({ ran: true, class: "fits", shrunk: false, placed: null, known: false, ...extra })
const side = (rules = []) => ({ ran: true, findings: rules.map((rule) => ({ rule, selector: null, excerpt: "" })) })

describe("checkSideOf", () => {
  test("takes the findings of the overflow check for the page and the viewport, with their rule and selector", () => {
    const entry = entryOf([
      finding(RULE.overflow, "div:nth-child(2)", { excerpt: "<div>" }),
      finding(RULE.layout, undefined),
      finding(RULE.overflow, "p", { viewport: WINDOW }),
      finding(RULE.overflow, "p", { page: "p1" }),
      finding(RULE.overflow, "p", { check: "focus" }),
    ])
    expect(checkSideOf(entry, "p0", TOUCH)).toEqual({
      ran: true,
      findings: [
        { rule: RULE.overflow, selector: "div:nth-child(2)", excerpt: "<div>" },
        { rule: RULE.layout, selector: null, excerpt: "" },
      ],
    })
  })

  test("did not run when the call failed, gave nothing or was cut", () => {
    expect(checkSideOf({ failed: "no_json: x" }, "p0", TOUCH)).toEqual({ ran: false, why: "no_json: x", findings: [] })
    expect(checkSideOf(undefined, "p0", TOUCH)).toMatchObject({ ran: false, why: "no answer" })
    expect(checkSideOf({ result: {}, cut: true }, "p0", TOUCH)).toMatchObject({ ran: false, why: "the result was cut" })
  })

  test("did not run when a not_run entry of the load has no check or the overflow check, and a reason that stops it", () => {
    const stopped = (extra) => entryOf([], [{ page: "p0", viewport: TOUCH, reason: "navigation_failed", ...extra }])
    expect(checkSideOf(stopped({}), "p0", TOUCH).ran).toBe(false)
    expect(checkSideOf(stopped({ check: "overflow" }), "p0", TOUCH).ran).toBe(false)
    expect(checkSideOf(stopped({ check: "focus" }), "p0", TOUCH).ran).toBe(true)
    expect(checkSideOf(stopped({ page: "p1" }), "p0", TOUCH).ran).toBe(true)
    expect(checkSideOf(stopped({ viewport: WINDOW }), "p0", TOUCH).ran).toBe(true)
  })

  test.each(["undecided", "stop_limit", "frames_not_checked"])("%s does not stop the check from running", (reason) => {
    expect(checkSideOf(entryOf([], [{ page: "p0", viewport: TOUCH, reason }]), "p0", TOUCH).ran).toBe(true)
  })
})

describe("outcomeOf in a window", () => {
  const outcome = (cls, rules, extra = {}) =>
    outcomeOf({ viewport: WINDOW, oracle: ran({ class: cls }), check: side(rules), added: false, ...extra })

  test.each([
    ["scrolls and reported", "scrolls", [RULE.overflow], OUTCOME.found],
    ["scrolls and not reported", "scrolls", [], OUTCOME.missed],
    ["scrolls, and only the other rule reported", "scrolls", [RULE.layout], OUTCOME.missed],
    ["fits and reported", "fits", [RULE.overflow], OUTCOME.reported],
    ["fits and not reported", "fits", [], OUTCOME.clean],
    ["fits, and only the other rule reported", "fits", [RULE.layout], OUTCOME.clean],
  ])("%s", (_what, cls, rules, expected) => {
    expect(outcome(cls, rules)).toBe(expected)
  })

  test("a page that is cut off is apart, reported or not", () => {
    expect(outcome("cut", [RULE.overflow])).toBe(OUTCOME.cut)
    expect(outcome("cut", [])).toBe(OUTCOME.cut)
  })
})

describe("outcomeOf at the touch viewport", () => {
  const outcome = (cls, shrunk, rules, extra = {}) =>
    outcomeOf({ viewport: TOUCH, oracle: ran({ class: cls, shrunk }), check: side(rules), added: false, ...extra })

  test.each([
    ["scrolls, and reported under the overflow rule", "scrolls", false, [RULE.overflow], OUTCOME.found],
    ["scrolls, and reported under the other rule", "scrolls", false, [RULE.layout], OUTCOME.found],
    ["scrolls and not reported", "scrolls", false, [], OUTCOME.missed],
    ["is shown shrunk, and reported under the other rule", "fits", true, [RULE.layout], OUTCOME.found],
    ["is shown shrunk, and reported under the overflow rule", "fits", true, [RULE.overflow], OUTCOME.found],
    ["is shown shrunk and not reported", "fits", true, [], OUTCOME.missed],
    ["is shown shrunk and scrolls, reported under both", "scrolls", true, [RULE.overflow, RULE.layout], OUTCOME.found],
    ["is shown shrunk and scrolls, and not reported", "scrolls", true, [], OUTCOME.missed],
    ["is cut off and shown shrunk, and not reported", "cut", true, [], OUTCOME.missed],
    ["fits and is not shrunk, and reported under either rule", "fits", false, [RULE.layout], OUTCOME.reported],
    ["fits and is not shrunk, and reported under the overflow rule", "fits", false, [RULE.overflow], OUTCOME.reported],
    ["fits and is not shrunk, and not reported", "fits", false, [], OUTCOME.clean],
  ])("a page that %s", (_what, cls, shrunk, rules, expected) => {
    expect(outcome(cls, shrunk, rules)).toBe(expected)
  })

  test("a page that is cut off and not shrunk is apart, reported or not", () => {
    expect(outcome("cut", false, [RULE.layout])).toBe(OUTCOME.cut)
    expect(outcome("cut", false, [])).toBe(OUTCOME.cut)
  })

  test("is not run when either side did not run, before anything else", () => {
    const check = { ran: false, why: "x", findings: [] }
    expect(outcomeOf({ viewport: TOUCH, oracle: ran(), check, added: false })).toBe(OUTCOME.notRun)
    expect(outcomeOf({ viewport: TOUCH, oracle: { ran: false, why: "y" }, check: side(), added: false })).toBe(
      OUTCOME.notRun,
    )
    expect(outcomeOf({ viewport: TOUCH, oracle: ran({ placed: false }), check, added: true })).toBe(OUTCOME.notRun)
  })

  test("an added cause that found no place is apart, whatever the page does", () => {
    expect(outcome("fits", false, [], { oracle: ran({ placed: false }), added: true })).toBe(OUTCOME.notPlaced)
    expect(outcome("fits", true, [], { oracle: ran({ placed: false, shrunk: true }), added: true })).toBe(
      OUTCOME.notPlaced,
    )
    expect(outcome("fits", false, [], { oracle: ran({ placed: true }), added: true })).toBe(OUTCOME.clean)
  })
})

describe("doesOf", () => {
  test.each([
    ["fits", false, DOES.fits],
    ["scrolls", false, DOES.scrolls],
    ["fits", true, DOES.shrunk],
    ["scrolls", true, DOES.shrunkAndScrolls],
    ["cut", false, DOES.cut],
    ["cut", true, DOES.shrunk],
  ])("a page of class %s, shrunk %s, does %s", (cls, shrunk, expected) => {
    expect(doesOf({ class: cls, shrunk })).toBe(expected)
  })
})

describe("reportedOn", () => {
  test("in a window only the rule on horizontal overflow counts, at the touch viewport either does", () => {
    expect(reportedOn(WINDOW, side([RULE.layout]))).toBe(false)
    expect(reportedOn(WINDOW, side([RULE.overflow]))).toBe(true)
    expect(reportedOn(TOUCH, side([RULE.layout]))).toBe(true)
    expect(reportedOn(TOUCH, side())).toBe(false)
  })
})

describe("relationOf", () => {
  const match = (extra) => ({ named: 1, itself: false, up: null, inside: false, page: false, ...extra })

  test("takes the first that applies, in the order itself, around, inside, page, else", () => {
    expect(relationOf(match({ itself: true, up: 1, inside: true, page: true }))).toBe(RELATION.itself)
    expect(relationOf(match({ up: 2, inside: true, page: true }))).toBe(RELATION.around)
    expect(relationOf(match({ inside: true, page: true }))).toBe(RELATION.inside)
    expect(relationOf(match({ page: true }))).toBe(RELATION.page)
    expect(relationOf(match({}))).toBe(RELATION.other)
  })

  test("a selector that names no element, or is not a selector, names nothing", () => {
    expect(relationOf(match({ named: 0 }))).toBe(RELATION.nothing)
    expect(relationOf(match({ named: null }))).toBe(RELATION.nothing)
  })
})

describe("resolved", () => {
  const overflow = { rule: RULE.overflow, selector: "div", excerpt: "" }

  test("gives a finding of the overflow rule how many elements it names, its relation and, for around, how far up", () => {
    const match = { named: 3, itself: false, up: 2, inside: false, page: false }
    expect(resolved(overflow, match, true)).toEqual({ ...overflow, named: 3, relation: RELATION.around, up: 2 })
    expect(resolved(overflow, { ...match, itself: true }, true)).toMatchObject({ relation: RELATION.itself, up: null })
  })

  test("has no relation when the cause is not known, and names nothing known when it was not resolved", () => {
    const match = { named: 1, itself: true, up: null, inside: false, page: false }
    expect(resolved(overflow, match, false)).toEqual({ ...overflow, named: 1, relation: null, up: null })
    expect(resolved({ ...overflow, selector: null }, undefined, true)).toMatchObject({
      named: null,
      relation: RELATION.nothing,
    })
  })

  test("another rule's finding names nothing of the cause", () => {
    const other = { rule: RULE.layout, selector: null, excerpt: "" }
    expect(resolved(other, undefined, true)).toEqual({ ...other, named: null, relation: null, up: null })
  })
})

describe("selectorAnswer", () => {
  const found = (relation) => ({ relation })

  test("is the best relation of the findings, with how many there are and how many name something else", () => {
    const answer = selectorAnswer([
      found(RELATION.other),
      found(RELATION.page),
      found(RELATION.other),
      found(RELATION.inside),
    ])
    expect(answer).toEqual({ best: RELATION.inside, findings: 4, other: 2 })
  })

  test("nothing is the worst, else is better than nothing", () => {
    expect(selectorAnswer([found(RELATION.nothing), found(RELATION.other)]).best).toBe(RELATION.other)
    expect(selectorAnswer([found(RELATION.nothing)]).best).toBe(RELATION.nothing)
  })

  test("is null with no finding that has a relation", () => {
    expect(selectorAnswer([])).toBeNull()
    expect(selectorAnswer([found(null)])).toBeNull()
  })
})

describe("the words of a label", () => {
  test("the oracle says shrunk when the page is shrunk, whatever its class, else its class", () => {
    expect(wordOf({ class: "scrolls", shrunk: true })).toBe("shrunk")
    expect(wordOf({ class: "cut", shrunk: false })).toBe("cut")
  })

  test("a window's load takes the desktop label and a touch viewport's the phone label", () => {
    expect(labelNameOf(WINDOW)).toBe("desktop")
    expect(labelNameOf(TOUCH)).toBe("phone")
  })
})

describe("loadRecord", () => {
  const labels = { desktop: "fits", phone: "scrolls", cause: "wide", why: "a table" }
  const check = {
    ran: true,
    findings: [
      { rule: RULE.overflow, selector: "#wide", excerpt: "<div" },
      { rule: RULE.layout, selector: null, excerpt: "" },
      { rule: RULE.overflow, selector: "section", excerpt: "<section" },
    ],
  }
  const matches = [
    { named: 1, itself: true, up: null, inside: false, page: false },
    { named: 1, itself: false, up: 1, inside: false, page: false },
  ]

  test("a written case: the label, whether it agrees, the outcomes and what each selector names", () => {
    const oracle = ran({ class: "scrolls", known: true, matches, tried: [], reach: null })
    const record = loadRecord({ load: { kind: "cases", page: "/c.html", viewport: TOUCH, labels }, check, oracle })
    expect(record.label).toEqual({
      viewport: "phone",
      says: "scrolls",
      oracle: "scrolls",
      agrees: true,
      cause: "wide",
      why: "a table",
    })
    expect(record.outcome).toBe(OUTCOME.found)
    expect(record.check.findings.map((one) => [one.rule, one.relation, one.up])).toEqual([
      [RULE.overflow, RELATION.itself, null],
      [RULE.layout, null, null],
      [RULE.overflow, RELATION.around, 1],
    ])
    expect(record.selector).toEqual({ best: RELATION.itself, findings: 2, other: 0 })
    expect(record.oracle.matches).toBeUndefined()
    expect(record.check).toMatchObject({ overflow: true, layout: true })
    expect(record).not.toHaveProperty("added")
  })

  test("a load found only by the other rule, because the page is shown shrunk, has no selector answer", () => {
    const record = loadRecord({
      load: { kind: "mdn", page: "/p.html", viewport: TOUCH },
      check: side([RULE.layout]),
      oracle: ran({ shrunk: true, known: true, matches: [] }),
    })
    expect(record.outcome).toBe(OUTCOME.found)
    expect(record.check).toMatchObject({ overflow: false, layout: true })
    expect(record.selector).toBeNull()
  })

  test("a label that the oracle does not agree with", () => {
    const record = loadRecord({
      load: { kind: "cases", page: "/c.html", viewport: WINDOW, labels },
      check: side(),
      oracle: ran({ class: "scrolls", matches: [] }),
    })
    expect(record.label).toMatchObject({ viewport: "desktop", says: "fits", oracle: "scrolls", agrees: false })
    expect(record.selector).toBeNull()
  })

  test("a label of a load whose oracle did not run says so, and agrees with nothing", () => {
    const record = loadRecord({
      load: { kind: "cases", page: "/c.html", viewport: WINDOW, labels },
      check: side(),
      oracle: { ran: false, why: "took too long" },
    })
    expect(record.label).toMatchObject({ says: "fits", oracle: null, agrees: null })
    expect(record.outcome).toBe(OUTCOME.notRun)
  })

  test("a load with a cause added keeps it and how many findings the plain load had", () => {
    const record = loadRecord({
      load: { kind: "mdn", page: "/p.html", viewport: TOUCH, added: { cause: "block", at: "top" } },
      check: side(),
      oracle: ran({ class: "scrolls", placed: true, matches: [] }),
      already: 2,
    })
    expect(record).toMatchObject({ added: { cause: "block", at: "top" }, already: 2 })
    expect(record.outcome).toBe(OUTCOME.missed)
    expect(record).not.toHaveProperty("label")
  })

  test("a selector is not read against a cause that is not known", () => {
    const record = loadRecord({
      load: { kind: "mdn", page: "/p.html", viewport: TOUCH },
      check,
      oracle: ran({ class: "scrolls", known: false, matches }),
    })
    expect(record.check.findings.every((one) => one.relation === null)).toBe(true)
    expect(record.selector).toBeNull()
  })
})
