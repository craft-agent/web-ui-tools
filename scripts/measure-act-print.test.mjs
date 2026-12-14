import { describe, expect, test } from "bun:test"
import {
  caseSections,
  marksLine,
  marksOf,
  notCoveredLines,
  reportText,
  rulesLine,
  sideLines,
  sideTable,
} from "./measure-act-print.mjs"

const side = (outcome, extra = {}) => ({
  outcome,
  ran: outcome !== "not_run",
  reported: [],
  undecided: [],
  frames: false,
  left: false,
  other: [],
  ...extra,
})
const record = (act, title, expected, check, plain, extra = {}) => ({
  id: title,
  act,
  title,
  expected,
  path: `testcases/${act}/${title}.html`,
  refresh: false,
  outside: [],
  check,
  plain,
  ...extra,
})

const data = {
  corpus: { revision: "93c033bb89cb0f41168008c8bea9660d74930db3", cases: 10, rules: 5 },
  engine: {
    rules: "4.14.1",
    browser: "159.0",
    ran: 63,
    tagged_not_run: [
      { id: "audio-caption", why: "deprecated" },
      { id: "p-as-heading", why: "experimental" },
    ],
  },
  viewport: "1440x900",
  scheme: "light",
  covered: [
    { act: "aaa111", name: "Alpha", approved: true, rules: ["image-alt", "role-img-alt"], outside: [], cases: [] },
    { act: "bbb222", name: "Beta | bar", approved: false, rules: ["label"], outside: [], cases: [] },
  ],
  notCovered: {
    notRun: [
      {
        act: "ccc333",
        name: "Gamma",
        approved: false,
        rules: [
          { id: "audio-caption", why: "deprecated" },
          { id: "r-best", why: "other tags" },
        ],
        cases: 4,
      },
    ],
    unmapped: [],
    gone: ["ddd444", "eee555"],
  },
  records: [
    record(
      "aaa111",
      "Failed 1",
      "failed",
      side("found", { reported: ["image-alt"] }),
      side("found", { reported: ["image-alt"] }),
    ),
    record(
      "aaa111",
      "Failed 2",
      "failed",
      side("missed", { frames: true }),
      side("undecided", { undecided: ["image-alt"] }),
      {
        refresh: true,
      },
    ),
    record(
      "aaa111",
      "Passed 1",
      "passed",
      side("clean"),
      side("not_run", { why: "took over 60 seconds", left: true }),
      { outside: ["github.com"] },
    ),
    record("bbb222", "Passed 2", "passed", side("reported", { reported: ["label"] }), side("clean")),
    record("bbb222", "Inapplicable 1", "inapplicable", side("clean"), side("clean")),
  ],
}

describe("sideTable", () => {
  const lines = sideTable(data, "check").split("\n")

  test("has a row for each rule and the three sums", () => {
    expect(lines).toHaveLength(2 + 2 + 3)
    expect(lines[2]).toBe(
      "| aaa111 | Alpha | approved | image-alt, role-img-alt | 2 | 1 | 0 | 1 | 0 | 1 | 1 | 0 | 0 | 0 |",
    )
    expect(lines[3]).toBe("| bbb222 | Beta \\| bar | proposed | label | 0 | 0 | 0 | 0 | 0 | 2 | 1 | 0 | 1 | 0 |")
  })

  test("sums the approved rules, the proposed rules and all", () => {
    expect(lines[4]).toBe("| approved rules |  |  |  | 2 | 1 | 0 | 1 | 0 | 1 | 1 | 0 | 0 | 0 |")
    expect(lines[5]).toBe("| proposed rules |  |  |  | 0 | 0 | 0 | 0 | 0 | 2 | 1 | 0 | 1 | 0 |")
    expect(lines[6]).toBe("| all |  |  |  | 2 | 1 | 0 | 1 | 0 | 3 | 2 | 0 | 1 | 0 |")
  })
})

test("sideLines tells four shares of the test cases that ran", () => {
  expect(sideLines(data, "plain")).toEqual([
    "- Approved rules, test cases that expect `failed` and ran: found 1 of 2 (50%, 9% to 91%); found or undecided 2 of 2 (100%, 34% to 100%)",
    "- Approved rules, test cases that expect none and ran: reported 0 of 0",
    "- All rules, test cases that expect `failed` and ran: found 1 of 2 (50%, 9% to 91%); found or undecided 2 of 2 (100%, 34% to 100%)",
    "- All rules, test cases that expect none and ran: reported 0 of 2 (0%, 0% to 66%)",
  ])
})

describe("marksOf", () => {
  test("gives the marks in order, or nothing", () => {
    expect(marksOf(data.records[0])).toBe("")
    const all = { ...data.records[2], refresh: true, check: side("clean", { frames: true }) }
    expect(marksOf(all)).toBe(" [refresh, outside: github.com, left, frames]")
  })
})

describe("caseSections", () => {
  const [disagree, notRun, differ] = caseSections(data.records)

  test("lists where the check disagrees with ACT", () => {
    expect(disagree).toBe(
      [
        "## Where the check disagrees with ACT (2)",
        "",
        "- `aaa111` Failed 2 expects failed: missed; axe-core run plainly: undecided [refresh, frames] — testcases/aaa111/Failed 2.html",
        "- `bbb222` Passed 2 expects passed: reported; axe-core run plainly: clean — testcases/bbb222/Passed 2.html",
      ].join("\n"),
    )
  })

  test("lists what did not run, with why", () => {
    expect(notRun).toBe(
      [
        "## Not run (1)",
        "",
        "- `aaa111` Passed 1 expects passed: the check: clean; axe-core run plainly: took over 60 seconds [outside: github.com, left] — testcases/aaa111/Passed 1.html",
      ].join("\n"),
    )
  })

  test("lists where the sides differ, with the rules they rest on", () => {
    expect(differ.split("\n").slice(0, 2)).toEqual(["## Where the check and axe-core run plainly differ (3)", ""])
    expect(differ).toContain("the check missed; axe-core run plainly undecided (image-alt) [refresh, frames]")
    expect(differ).toContain("the check clean; axe-core run plainly did not run")
    expect(differ).toContain("the check reported (label); axe-core run plainly clean")
  })

  test("says None. for an empty section", () => {
    const [first] = caseSections([data.records[4]])
    expect(first).toBe("## Where the check disagrees with ACT (0)\n\nNone.")
  })
})

test("notCoveredLines counts the rules and the test cases", () => {
  expect(notCoveredLines(data.notCovered)).toEqual([
    "- Named only by rules the check does not run (1 rule, 4 test cases): `ccc333` Gamma (audio-caption, deprecated and r-best, other tags)",
    "- Named by no rule of axe-core (0 rules, 0 test cases): none",
    "- Named by axe-core and gone from the corpus: `ddd444`, `eee555`",
  ])
})

test("rulesLine and marksLine say it plainly when nothing is left out or marked", () => {
  expect(rulesLine({ ran: 63, tagged_not_run: [] })).toBe("- Rules: 63 ran under the check's tags")
  expect(marksLine([data.records[4]])).toBe(
    "- Marks: 0 asked for another host, 0 hold a refresh, 0 left for another address during the plain run, 0 had frames the check did not look into",
  )
})

test("reportText opens with the header and the two sides", () => {
  const text = reportText(data)
  expect(text.split("\n").slice(0, 10)).toEqual([
    "# The accessibility check against the ACT test cases",
    "",
    "- Corpus: w3c/wcag-act-rules at 93c033bb89cb, 10 test cases of 5 rules",
    "- Engine: axe-core 4.14.1, Chromium 159.0",
    "- Rules: 63 ran under the check's tags; 2 more have one of the tags and do not run: audio-caption (deprecated), p-as-heading (experimental)",
    "- Each test case loaded once at 1440x900 in the light scheme, requests to other hosts stopped",
    "- Measured: 5 test cases of 2 ACT rules (1 approved, 1 proposed)",
    "- Marks: 1 asked for another host, 1 hold a refresh, 1 left for another address during the plain run, 1 had frames the check did not look into",
    "",
    "## The check",
  ])
  expect(text).toContain("\n\n## The check\n\n| ACT rule |")
  expect(text).toContain("\n\n## axe-core run plainly\n\n| ACT rule |")
  expect(text).toContain("\n\n## Not covered\n\n")
})
