import { describe, expect, test } from "bun:test"
import { RULE, loadRecord } from "./measure-overflow-judge.mjs"
import { checkText, oracleText, whereOf } from "./measure-overflow-lists.mjs"
import { reportText } from "./measure-overflow-print.mjs"
import { share } from "./measure-shared.mjs"

const WINDOW = "1440x900"
const TOUCH = "375x812-touch"
const REVISION = "0123456789abcdef0123456789abcdef01234567"

const keys = (moved) => [{ input: "keys", at: null, direction: "right", moved }]
const swipe = (moved) => [{ input: "swipe", at: 1, direction: "right", moved }]
const none = (count) => Array.from({ length: count }, () => ({ input: "swipe", at: 0, direction: "right", moved: 0 }))

const NO_TAG = { content: null, kind: "none" }
const DEVICE = { content: "width=device-width", kind: "device-width" }
const SCALED = { content: "width=device-width, initial-scale=1", kind: "device-width, initial-scale=1" }

/** The oracle's answer for a load, as `measureLoad` gives it. */
const oracleOf = (cls, extra = {}) => ({
  ran: true,
  start: { left: 0, top: 0, scale: 1 },
  tag: NO_TAG,
  tried: cls === "scrolls" ? keys(40) : none(6),
  reach: cls === "scrolls" ? null : [0, cls === "cut" ? 425 : 0],
  class: cls,
  shrunk: false,
  known: false,
  placed: null,
  retried: false,
  matches: [],
  ...extra,
})

/** The oracle's answer for a page that the browser zoomed out, with the tag of the page. */
const shrunkOracle = (extra = {}) =>
  oracleOf("fits", { shrunk: true, start: { left: 0, top: 0, scale: 0.4618 }, tag: DEVICE, ...extra })

/** The check's side with the findings `[rule, selector]`. */
const sideOf = (...findings) => ({
  ran: true,
  findings: findings.map(([rule, selector = null]) => ({ rule, selector, excerpt: "" })),
})

const OVERFLOW = RULE.overflow
const LAYOUT = RULE.layout
const itself = { named: 1, itself: true, up: null, inside: false, page: false }
const labels = (desktop, phone, cause = null) => ({ desktop, phone, cause, why: `${desktop} and ${phone}` })
const MDN = (name) => `/corpus/mdn/${name}.html`
const CASE = (name) => `/cases/overflow/${name}.html`

const loads = [
  loadRecord({
    load: { kind: "cases", page: CASE("a"), viewport: WINDOW, labels: labels("scrolls", "scrolls", "wide") },
    check: sideOf([OVERFLOW, "#wide"]),
    oracle: oracleOf("scrolls", { known: true, matches: [itself] }),
  }),
  loadRecord({
    load: { kind: "cases", page: CASE("a"), viewport: TOUCH, labels: labels("scrolls", "scrolls", "wide") },
    check: sideOf([OVERFLOW, "#wide"]),
    oracle: oracleOf("scrolls", { known: true, matches: [itself], tried: swipe(150), tag: SCALED }),
  }),
  loadRecord({
    load: { kind: "cases", page: CASE("b"), viewport: WINDOW, labels: labels("fits", "shrunk") },
    check: sideOf(),
    oracle: oracleOf("fits"),
  }),
  loadRecord({
    load: { kind: "cases", page: CASE("b"), viewport: TOUCH, labels: labels("fits", "shrunk") },
    check: sideOf([LAYOUT]),
    oracle: oracleOf("fits", { shrunk: true, start: { left: 0, top: 0, scale: 0.34 } }),
  }),
  loadRecord({ load: { kind: "mdn", page: MDN("p"), viewport: WINDOW }, check: sideOf(), oracle: oracleOf("fits") }),
  loadRecord({
    load: { kind: "mdn", page: MDN("p"), viewport: TOUCH },
    check: sideOf([OVERFLOW, "body"]),
    oracle: oracleOf("fits", { tag: DEVICE }),
  }),
  loadRecord({ load: { kind: "mdn", page: MDN("q"), viewport: WINDOW }, check: sideOf(), oracle: oracleOf("scrolls") }),
  loadRecord({
    load: { kind: "mdn", page: MDN("q"), viewport: TOUCH },
    check: { ran: false, why: "navigation_failed", findings: [] },
    oracle: oracleOf("fits"),
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("r"), viewport: WINDOW },
    check: sideOf([OVERFLOW, "main"]),
    oracle: oracleOf("cut"),
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("r"), viewport: TOUCH },
    check: sideOf(),
    oracle: oracleOf("fits", { tag: DEVICE }),
  }),
  loadRecord({ load: { kind: "mdn", page: MDN("s"), viewport: WINDOW }, check: sideOf(), oracle: oracleOf("fits") }),
  loadRecord({
    load: { kind: "mdn", page: MDN("s"), viewport: TOUCH },
    check: sideOf([OVERFLOW, "div"]),
    oracle: shrunkOracle(),
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("p"), viewport: TOUCH, added: { cause: "block", at: "top" } },
    check: sideOf([OVERFLOW, "div:nth-child(1)"]),
    oracle: oracleOf("scrolls", { known: true, placed: true, matches: [itself], tried: swipe(140), tag: SCALED }),
    already: 1,
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("p"), viewport: TOUCH, added: { cause: "word", at: "deep" } },
    check: sideOf(),
    oracle: oracleOf("fits", { placed: false, tag: DEVICE }),
    already: 1,
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("p"), viewport: TOUCH, added: { cause: "row", at: "top" } },
    check: sideOf([OVERFLOW, "div"]),
    oracle: shrunkOracle({ placed: true }),
    already: 0,
  }),
  loadRecord({
    load: { kind: "mdn", page: MDN("p"), viewport: TOUCH, added: { cause: "image", at: "top" } },
    check: sideOf(),
    oracle: shrunkOracle({ placed: true }),
    already: 0,
  }),
]

const data = {
  engine: { browser: "159.0" },
  corpora: { mdn: REVISION },
  kinds: ["cases", "mdn"],
  viewports: [WINDOW, TOUCH],
  touch: TOUCH,
  scheme: "light",
  causes: ["block", "word", "row", "image"],
  loads,
}

/** The lines of the report from a heading up to the next one of its level, without the empty lines. */
function sectionOf(text, heading) {
  const lines = text.split("\n")
  const start = lines.findIndex((line) => line.startsWith(`## ${heading}`))
  const end = lines.findIndex((line, at) => at > start && line.startsWith("## "))
  return lines.slice(start, end === -1 ? undefined : end).filter((line) => line !== "")
}

describe("reportText", () => {
  const text = reportText(data)

  test("the header says what was measured, how, what the words mean, and why both symptoms count at a touch viewport", () => {
    expect(text.split("\n\n## ")[0].split("\n")).toEqual([
      "# The overflow check against what scrolling shows",
      "",
      "- Engine: Chromium 159.0",
      "- Pages: written cases, mdn 0123456789ab",
      "- Each page loaded at 1440x900 and at 375x812-touch in the light scheme, reduced motion asked for, requests to other hosts stopped",
      "- A page scrolls when an input of the browser moves it sideways: in a window the arrow keys, then a wheel at three heights of the view; at a touch viewport a swipe at three heights; the position of the visual viewport is what is read",
      "- A page is cut off when no such input moves it and a script that scrolls it does: content lies past the edge, out of a person's reach",
      "- A page is shown shrunk when, at a touch viewport, the browser shows it at a scale under 1",
      "- At a touch viewport a page that scrolls and a page that is shown shrunk both count as a fault: without `initial-scale=1` the browser zooms a page out until its content fits, so an overflow shows as a page shown shrunk",
      "- Causes: 1 real pages that fit at 375x812-touch got each of 4 causes at both places, 4 loads, the check and the oracle both loading the page with the cause in it",
      "- How far an input moved a page differs a little from run to run, so it is not in this report; it is in the file `--out` writes",
    ])
  })

  test("the table of the check counts the plain loads by kind and viewport, and says what is held against what", () => {
    expect(sectionOf(text, "The check against what the page does")).toEqual([
      "## The check against what the page does",
      "- At 1440x900: `horizontal_overflow` against a page that scrolls sideways",
      "- At 375x812-touch: either rule against a page that scrolls sideways or is shown shrunk",
      "| Kind | Viewport | Loads | Not run | Cut off and reported | Cut off and not reported | Compared | Found | Missed | Reported with no fault | Clean |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| cases | 1440x900 | 2 | 0 | 0 | 0 | 2 | 1 | 0 | 0 | 1 |",
      "| cases | 375x812-touch | 2 | 0 | 0 | 0 | 2 | 2 | 0 | 0 | 0 |",
      "| mdn | 1440x900 | 4 | 0 | 1 | 0 | 3 | 0 | 1 | 0 | 2 |",
      "| mdn | 375x812-touch | 4 | 1 | 0 | 0 | 3 | 1 | 0 | 1 | 1 |",
      "| all | 1440x900 | 6 | 0 | 1 | 0 | 5 | 1 | 1 | 0 | 3 |",
      "| all | 375x812-touch | 6 | 1 | 0 | 0 | 5 | 3 | 0 | 1 | 1 |",
      `- all, 1440x900: of the loads that scroll, the check found ${share(1, 2)}`,
      `- all, 1440x900: of the loads that fit, the check reported ${share(0, 3)}`,
      `- all, 375x812-touch: of the loads that scroll or are shown shrunk, the check found ${share(3, 3)}`,
      `- all, 375x812-touch: of the loads that fit and are not shown shrunk, the check reported ${share(1, 2)}`,
      `- cases, 1440x900: of the loads that scroll, the check found ${share(1, 1)}`,
      `- cases, 1440x900: of the loads that fit, the check reported ${share(0, 1)}`,
      `- cases, 375x812-touch: of the loads that scroll or are shown shrunk, the check found ${share(2, 2)}`,
      `- cases, 375x812-touch: of the loads that fit and are not shown shrunk, the check reported ${share(0, 0)}`,
      `- mdn, 1440x900: of the loads that scroll, the check found ${share(0, 1)}`,
      `- mdn, 1440x900: of the loads that fit, the check reported ${share(0, 2)}`,
      `- mdn, 375x812-touch: of the loads that scroll or are shown shrunk, the check found ${share(1, 1)}`,
      `- mdn, 375x812-touch: of the loads that fit and are not shown shrunk, the check reported ${share(1, 2)}`,
    ])
  })

  test("the tables of rules give a row for every combination of what the page does and its viewport tag that occurs", () => {
    expect(sectionOf(text, "Which rule, at the touch viewport")).toEqual([
      "## Which rule, at the touch viewport",
      "### Plain loads",
      "| The page | Viewport tag | Loads | No finding | `horizontal_overflow` alone | `layout_wider_than_viewport` alone | Both |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| fits | device-width | 2 | 1 | 1 | 0 | 0 |",
      "| scrolls | device-width, initial-scale=1 | 1 | 0 | 1 | 0 | 0 |",
      "| shown shrunk | none | 1 | 0 | 0 | 1 | 0 |",
      "| shown shrunk | device-width | 1 | 0 | 1 | 0 | 0 |",
      "### Loads with an added cause",
      "| The page | Viewport tag | Loads | No finding | `horizontal_overflow` alone | `layout_wider_than_viewport` alone | Both |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| scrolls | device-width, initial-scale=1 | 1 | 0 | 1 | 0 | 0 |",
      "| shown shrunk | device-width | 2 | 1 | 1 | 0 | 0 |",
    ])
  })

  test("the table of causes has a row for each cause at each place and at both, and splits the shrunk pages from the rest", () => {
    expect(sectionOf(text, "By kind of added cause")).toEqual([
      "## By kind of added cause",
      "| Cause | Place | Loads | No place | Not run | Scrolls | Shown shrunk (and does not scroll) | Cut off | Fits | Found | Missed | Reported with no fault | Clean | Already reported before |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| block | top | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 |",
      "| block | deep | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| block | both | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 |",
      "| word | top | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| word | deep | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |",
      "| word | both | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |",
      "| row | top | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |",
      "| row | deep | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| row | both | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |",
      "| image | top | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |",
      "| image | deep | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| image | both | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |",
      `- \`block\`: of the loads that scroll or are shown shrunk, the check found ${share(1, 1)}`,
      `- \`block\`: of the loads that fit and are not shown shrunk, the check reported ${share(0, 0)}`,
      `- \`row\`: of the loads that scroll or are shown shrunk, the check found ${share(1, 1)}`,
      `- \`row\`: of the loads that fit and are not shown shrunk, the check reported ${share(0, 0)}`,
      `- \`image\`: of the loads that scroll or are shown shrunk, the check found ${share(0, 1)}`,
      `- \`image\`: of the loads that fit and are not shown shrunk, the check reported ${share(0, 0)}`,
    ])
  })

  test("the table of selectors counts the found loads whose cause is known and that have a finding of the overflow rule", () => {
    expect(sectionOf(text, "What the selector names").slice(3, 5)).toEqual([
      "| written cases |  | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| block | top | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |",
    ])
  })

  test("the table of the labels gives a row for each viewport and label, and how often they agree", () => {
    expect(sectionOf(text, "The written cases against their labels")).toEqual([
      "## The written cases against their labels",
      "| Viewport | Label | Loads | Not run | Oracle: fits | Oracle: scrolls | Oracle: cut off | Oracle: shown shrunk | Check: horizontal_overflow | Check: layout_wider_than_viewport | Check: neither |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| desktop | fits | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 |",
      "| desktop | scrolls | 1 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |",
      "| desktop | cut | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| phone | fits | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| phone | scrolls | 1 | 0 | 0 | 1 | 0 | 0 | 1 | 0 | 0 |",
      "| phone | cut | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |",
      "| phone | shrunk | 1 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 0 |",
      "- A load can be reported under both rules: Check columns count the loads the check ran on, Oracle columns the loads the oracle ran on",
      `- The labels and the oracle agree on ${share(4, 4)} of the loads of the written cases the oracle ran on`,
    ])
  })

  test("the lists give the count in the heading, and a line for each load with where it is, what the oracle saw and what the check reported", () => {
    expect(sectionOf(text, "Missed")).toEqual([
      "## Missed (2)",
      "- mdn /corpus/mdn/q.html 1440x900: the oracle: scrolls, moved by the arrow keys towards the right, no viewport tag; the check: nothing",
      "- mdn /corpus/mdn/p.html 375x812-touch with `image` at top: the oracle: fits, no input moved it (6 tried) and a script could not, shown shrunk at scale 0.46, viewport tag `width=device-width`; the check: nothing",
    ])
    expect(sectionOf(text, "Reported with no fault")).toEqual([
      "## Reported with no fault (1)",
      "- mdn /corpus/mdn/p.html 375x812-touch: the oracle: fits, no input moved it (6 tried) and a script could not, viewport tag `width=device-width`; the check: horizontal_overflow `body`",
    ])
    expect(sectionOf(text, "Cut off")).toEqual([
      "## Cut off (1)",
      "- mdn /corpus/mdn/r.html 1440x900: the oracle: cut off, no input moved it (6 tried), a script moved it 0 px to the left and 425 px to the right, no viewport tag; the check: horizontal_overflow `main`",
    ])
    expect(sectionOf(text, "Added causes with no place")).toEqual([
      "## Added causes with no place (1)",
      "- mdn /corpus/mdn/p.html 375x812-touch with `word` at deep: the oracle: fits, no input moved it (6 tried) and a script could not, viewport tag `width=device-width`; the check: nothing",
    ])
    expect(sectionOf(text, "Not run")).toEqual([
      "## Not run (1)",
      "- mdn /corpus/mdn/q.html 375x812-touch: the check: navigation_failed; the oracle: ran",
    ])
  })

  test("the lists about shrunk pages are gone, and a list of what is not there says none", () => {
    expect(text).not.toContain("## Shown shrunk and not reported")
    expect(text).not.toContain("## Reported as laid out wider and not shrunk")
    expect(sectionOf(text, "Where a label and the oracle differ")).toEqual([
      "## Where a label and the oracle differ (0)",
      "None.",
    ])
  })

  test("the sections come in their order", () => {
    const headings = text.split("\n").filter((line) => /^## /.test(line))
    expect(headings.map((line) => line.replace(/ \(\d+\)$/, ""))).toEqual([
      "## The check against what the page does",
      "## Which rule, at the touch viewport",
      "## By kind of added cause",
      "## What the selector names",
      "## The written cases against their labels",
      "## Missed",
      "## Reported with no fault",
      "## Cut off",
      "## Selectors that name something else or nothing",
      "## Where a label and the oracle differ",
      "## Added causes with no place",
      "## Not run",
    ])
  })

  test("the pixels an input moved a page by are in no line, since they differ from run to run", () => {
    expect(text).not.toContain("150")
    expect(text).not.toContain("140")
  })
})

describe("a report with no cause added", () => {
  test("says so in the header, and has no table of causes and no table of rules with a cause", () => {
    const text = reportText({ ...data, causes: [], loads: loads.filter((one) => one.added === undefined) })
    expect(text).toContain("- Causes: none added")
    expect(sectionOf(text, "By kind of added cause")).toEqual(["## By kind of added cause", "None."])
    const rules = sectionOf(text, "Which rule, at the touch viewport")
    expect(rules.at(-2)).toBe("### Loads with an added cause")
    expect(rules.at(-1)).toBe("None.")
  })
})

describe("a line of a list", () => {
  test("names the cause and the place that were added", () => {
    expect(whereOf({ kind: "mdn", page: "/p.html", viewport: TOUCH, added: { cause: "row", at: "deep" } })).toBe(
      "mdn /p.html 375x812-touch with `row` at deep",
    )
  })

  test("says what the oracle saw of a page shown shrunk, with its scale and viewport tag", () => {
    const answer = oracleOf("fits", { shrunk: true, start: { left: 0, top: 0, scale: 0.3409 }, tag: SCALED })
    expect(oracleText(answer)).toBe(
      "the oracle: fits, no input moved it (6 tried) and a script could not, shown shrunk at scale 0.34, viewport tag `width=device-width, initial-scale=1`",
    )
  })

  test("says nothing of a viewport tag the oracle did not read, and cuts a long one", () => {
    const { tag: _tag, ...unread } = oracleOf("fits")
    expect(oracleText(unread)).toBe("the oracle: fits, no input moved it (6 tried) and a script could not")
    const long = oracleOf("fits", { tag: { content: "x".repeat(200), kind: "other" } })
    expect(oracleText(long)).toBe(
      `the oracle: fits, no input moved it (6 tried) and a script could not, viewport tag \`${"x".repeat(80)}\``,
    )
  })

  test("says why a side did not run", () => {
    expect(oracleText({ ran: false, why: "took over 120 seconds" })).toBe(
      "the oracle did not run (took over 120 seconds)",
    )
    expect(checkText({ ran: false, why: "no answer", findings: [] })).toBe("the check did not run (no answer)")
  })

  test("gives each rule, with its selector when it has one", () => {
    const check = sideOf([OVERFLOW, "div"], [LAYOUT])
    expect(checkText(check)).toBe("the check: horizontal_overflow `div`, layout_wider_than_viewport")
  })
})
