import { describe, expect, test } from "bun:test"
import { ANSWER_CHECKS, compareAnswers } from "./measure-repeat-answers.mjs"
import { reportText } from "./measure-repeat-print.mjs"

const lines = (extra = {}) => ({
  ran: true,
  lines: { ...Object.fromEntries(ANSWER_CHECKS.map((check) => [check, []])), ...extra },
})
const record = (kind, page, viewport, answers, alone = null) => ({
  kind,
  page,
  name: "p0",
  viewport,
  answers,
  comparison: compareAnswers(answers),
  alone: alone && { answers: alone, comparison: compareAnswers(alone) },
})
const seen = 'finding {"rule":"color-contrast","severity":"fail","selector":"a"}'
const other = 'finding {"rule":"color-contrast","severity":"fail","selector":"a","count":2}'
const notRan = { ran: false, why: "no_json: died" }

const checks = [
  record("act", "/act/a.html", "1440x900", [lines(), lines(), lines()]),
  record(
    "focus",
    "/cases/focus/b.html",
    "1440x900",
    [lines({ accessibility: [seen] }), lines({ accessibility: [other] }), lines({ accessibility: [seen] })],
    [lines({ accessibility: [seen] }), lines({ accessibility: [other] })],
  ),
  record("focus", "/cases/focus/b.html", "375x812-touch", [lines(), notRan, lines()]),
  record("focus", "/cases/focus/c.html", "1440x900", [notRan, lines(), notRan]),
]
const size = (width, height) => ({ width, height })
const shots = [
  { kind: "act", page: "/act/a.html", viewport: "1440x900", outcome: { outcome: "same" }, alone: null },
  {
    kind: "focus",
    page: "/cases/focus/b.html",
    viewport: "1440x900",
    outcome: {
      outcome: "changed",
      changed_pixels: 12,
      pixels: 1_296_000,
      baseline: size(1440, 900),
      current: size(1440, 902),
    },
    alone: { outcome: "same" },
  },
  {
    kind: "focus",
    page: "/cases/focus/b.html",
    viewport: "375x812-touch",
    outcome: { outcome: "once", in: "second" },
    alone: null,
  },
  {
    kind: "focus",
    page: "/cases/focus/c.html",
    viewport: "1440x900",
    outcome: { outcome: "failed", why: "damaged (current)" },
    alone: null,
  },
  {
    kind: "focus",
    page: "/cases/focus/c.html",
    viewport: "375x812-touch",
    outcome: { outcome: "not_run", why: ["load_failed: boom"] },
    alone: null,
  },
]
const time = [
  { kind: "act", loads: 1, seconds: 2, ran: true },
  { kind: "act", loads: 1, seconds: 4, ran: true },
  { kind: "act", loads: 2, seconds: 5, ran: true },
  { kind: "act", loads: 2, seconds: 1, ran: false, why: "no_json: died" },
  { kind: "focus", loads: 1, seconds: 3, ran: true },
]
const data = {
  browser: { version: "159.0.8154.6", source: "a screenshot manifest" },
  corpora: { act: "93c033bb89cb4e5b8d0a0c1e1b0c4d6e7f8a9b0c" },
  kinds: ["act", "focus"],
  pages: { act: 1, focus: 2 },
  passes: 3,
  jobs: 1,
  parts: ["checks", "shots", "time"],
  checks,
  shots,
  time,
}

describe("reportText", () => {
  const report = reportText(data)

  test("starts with its title and a header that tells the browser and where it came from, the corpora, pages and passes", () => {
    expect(report.split("\n").slice(0, 8)).toEqual([
      "# Whether a check and its screenshots repeat",
      "",
      "- Browser: Chromium 159.0.8154.6 (from a screenshot manifest)",
      "- Corpora: act 93c033bb89cb",
      "- Pages: act 1, focus 2",
      "- Passes: 3; calls at once: 1; parts: checks, screenshots, time",
      "- Loaded in the light scheme, reduced motion asked for, requests to other hosts stopped: act at 1440x900; focus at 1440x900 and at 375x812-touch",
      "",
    ])
  })

  test("the table of checks has a row for each kind and one for all, and a line for the share that differs", () => {
    expect(report).toContain(
      [
        "## Checks",
        "",
        "| Kind | Pages | Loads | Not run in a pass | overflow | accessibility | focus | errors | requests | images | load | Differ in any check | Differ again alone |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        "| act | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
        "| focus | 2 | 3 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |",
        "| all | 3 | 4 | 2 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |",
        "",
        "- Loads that differ in any check, of those that ran in two passes or more: 1 of 3 (33%, 6% to 79%)",
      ].join("\n"),
    )
  })

  test("the table of screenshots and its share line", () => {
    expect(report).toContain(
      [
        "## Screenshots",
        "",
        "| Kind | Loads | Same | Changed | Changed again alone | Saved once only | Could not be compared | Not run |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
        "| act | 1 | 1 | 0 | 0 | 0 | 0 | 0 |",
        "| focus | 4 | 0 | 1 | 0 | 1 | 1 | 1 |",
        "| all | 5 | 1 | 1 | 0 | 1 | 1 | 1 |",
        "",
        "- Loads that changed, of those whose two screenshots were compared: 1 of 2 (50%, 9% to 91%)",
      ].join("\n"),
    )
  })

  test("the table of times: middles, slowest, a load, and the slowest call of all", () => {
    expect(report).toContain(
      [
        "## The time of a call",
        "",
        "| Kind | Loads in the call | Calls | Middle seconds | Slowest seconds | Middle seconds a load |",
        "| --- | --- | --- | --- | --- | --- |",
        "| act | 1 | 2 | 3.00 | 4.00 | 3.00 |",
        "| act | 2 | 1 | 5.00 | 5.00 | 2.50 |",
        "| focus | 1 | 1 | 3.00 | 3.00 | 3.00 |",
        "",
        "- Slowest call of all: act, 2 loads, 5.00 seconds",
        "- Calls that did not run: 1",
      ].join("\n"),
    )
  })

  test("the list of loads whose answers differ gives each line not every pass holds, and what alone gave", () => {
    expect(report).toContain(
      [
        "## Loads whose answers differ (1)",
        "",
        "- focus /cases/focus/b.html 1440x900 — alone: differs again in accessibility",
        `  - accessibility: ${other} — 1 of 3 passes`,
        `  - accessibility: ${seen} — 2 of 3 passes`,
      ].join("\n"),
    )
  })

  test("the lists of screenshots that changed, saved once only and could not be compared", () => {
    expect(report).toContain(
      [
        "## Pairs of screenshots that changed (1)",
        "",
        "- focus /cases/focus/b.html 1440x900 — 12 of 1296000 pixels; sizes 1440x900 and 1440x902; saved alone: same",
      ].join("\n"),
    )
    expect(report).toContain(
      "## Saved once only (1)\n\n- focus /cases/focus/b.html 375x812-touch: a file in the second folder only",
    )
    expect(report).toContain("## Could not be compared (1)\n\n- focus /cases/focus/c.html 1440x900: damaged (current)")
  })

  test("the list of what did not run: checks with a pass that gave no answer, screenshots with no file, calls", () => {
    expect(report).toContain(
      [
        "## Not run (4)",
        "",
        "- focus /cases/focus/b.html 375x812-touch: the checks ran in 2 of 3 passes: no_json: died",
        "- focus /cases/focus/c.html 1440x900: the checks ran in 1 of 3 passes: no_json: died",
        "- focus /cases/focus/c.html 375x812-touch: the screenshots: load_failed: boom",
        "- time of a call of 2 loads on act: no_json: died",
      ].join("\n"),
    )
  })

  test("a run of one part gives that part's sections and none other", () => {
    const only = reportText({ ...data, parts: ["time"], checks: undefined, shots: undefined })
    expect(only).toContain("## The time of a call")
    expect(only).not.toContain("## Checks")
    expect(only).not.toContain("## Screenshots")
    expect(only).not.toContain("Pairs of screenshots that changed")
  })

  test("the same data gives the same report", () => {
    expect(reportText(data)).toBe(report)
  })
})
