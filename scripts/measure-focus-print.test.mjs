import { describe, expect, test } from "bun:test"
import { reportText } from "./measure-focus-print.mjs"

const stop = (index, kind, oracle, outcome, extra = {}) => ({
  index,
  id: "",
  markup: `<a class="s${index}">`,
  path: "html:nth-child(1)",
  kind,
  rect: [0, 0, 10, 10],
  pixels: oracle === null ? null : { after: 0, before: 0, both: 0 },
  box: null,
  unstable: null,
  oracle,
  label: null,
  outcome,
  ...extra,
})

const load = (kind, page, viewport, stops, extra = {}) => ({
  kind,
  page,
  viewport,
  walk: { ran: true, stops: stops.length, ended: "left", still: true },
  check: { ran: true, findings: 0, stop_limit: false, frames: false },
  stops,
  findings: [],
  unreached: [],
  ...extra,
})

const shows = { after: 12, before: 9, both: 8 }
const boxed = { pixels: shows, box: [3, 4, 20, 10] }
const found = (selector, named, stops) => ({
  selector,
  excerpt: "<x>",
  named,
  stops,
  belongs: stops.length === 1 ? stops[0] : null,
})

const loads = [
  load("govuk", "/corpus/govuk/tests/a.html", "1440x900", [stop(0, "plain", "nothing", "found")], {
    expects: "failed",
    findings: [found("a", 1, [0])],
    check: { ran: true, findings: 1, stop_limit: false, frames: false },
  }),
  load(
    "govuk",
    "/corpus/govuk/tests/a.html",
    "375x812-touch",
    [
      stop(0, "plain", "nothing", "missed", { markup: `<a ${"x".repeat(150)}>` }),
      stop(1, "plain", "shows", "reported", boxed),
      stop(2, "plain", "faint", "apart: faint", { pixels: { after: 2, before: null, both: null } }),
      stop(3, "plain", "unstable", "apart: unstable", { unstable: "moving", shots: [10, 3], pixels: shows }),
      stop(4, "text", "shows", "apart: text"),
      stop(5, "frame", null, "apart: frame"),
      stop(7, "media", null, "apart: media", { markup: '<audio controls="">' }),
      stop(6, "plain", "shows", "clean", { pixels: shows }),
    ],
    { expects: "failed" },
  ),
  load(
    "cases",
    "/cases/focus/c.html",
    "1440x900",
    [
      stop(0, "plain", "nothing", "missed", { id: "n", label: true }),
      stop(1, "plain", "shows", "reported", { id: "s", label: false, ...boxed }),
      stop(2, "plain", "shows", "clean", { id: "t", label: true, pixels: shows }),
      stop(3, "plain", "nothing", "found", { id: "u", label: false }),
      stop(4, "plain", "nothing", "found"),
    ],
    {
      unreached: ["gone", "gone-too"],
      findings: [found("p", 5, []), found("q", 2, [1, 2]), found("???", null, []), found("r", 0, [])],
      check: { ran: true, findings: 4, stop_limit: false, frames: false },
    },
  ),
  load("mdn", "/corpus/mdn/m.html", "1440x900", [], {
    walk: { ran: false, why: "net::ERR" },
    check: { ran: false, why: "load_failed: x", findings: 0, stop_limit: false, frames: false },
  }),
]

const data = {
  engine: { browser: "159.0.8154.6" },
  corpora: { govuk: "e9e46115caf55f07a9302a5ee187687870510a09", mdn: "21973263ba859ff3477919087b488157f9d618a6" },
  kinds: ["cases", "mdn", "govuk"],
  viewports: ["1440x900", "375x812-touch"],
  scheme: "light",
  minPixels: 5,
  loads,
}
const report = reportText(data)
/** The text from a heading to the next one. */
const sectionOf = (heading) => report.split(`## ${heading}`)[1].split("\n## ")[0]

describe("reportText", () => {
  test("opens with the engine, the pages measured and how stops are told", () => {
    expect(report).toContain("- Engine: Chromium 159.0.8154.6")
    expect(report).toContain("- Pages: written cases, mdn 21973263ba85, govuk e9e46115caf5\n")
    expect(report).toContain("walked with Tab at 1440x900 and at 375x812-touch in the light scheme")
    expect(report).toContain("at least 5 pixels of the viewport differ")
  })

  test("gives a row for each kind measured and one for all", () => {
    const rows = sectionOf("By kind of page")
      .split("\n")
      .filter((line) => line.startsWith("| "))
    expect(rows[0]).toContain("| In a frame | In media controls | Text field |")
    expect(rows[2]).toBe("| cases | 1 | 1 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 2 | 1 | 1 | 1 |")
    expect(rows[3]).toBe("| mdn | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |")
    expect(rows[4]).toBe("| govuk | 1 | 2 | 9 | 1 | 1 | 1 | 0 | 0 | 1 | 1 | 4 | 1 | 1 | 1 | 1 |")
    expect(rows[5]).toBe("| all | 3 | 4 | 14 | 1 | 1 | 1 | 0 | 0 | 1 | 1 | 9 | 3 | 2 | 2 | 2 |")
  })

  test("gives the shares for all and for each kind that has compared stops", () => {
    const text = sectionOf("By kind of page")
    expect(text).toContain("- Stops the oracle saw nothing on: the check found 3 of 5 (60%")
    expect(text).toContain("- Stops that show focus: the check reported 2 of 4 (50%")
    expect(text).toContain("- cases: stops the oracle saw nothing on: the check found 2 of 3")
    expect(text).toContain("- govuk: stops that show focus: the check reported 1 of 2")
    expect(text).not.toContain("- mdn:")
  })

  test("tells the labels against the oracle, only when the written cases are measured", () => {
    const text = sectionOf("The written cases against their labels")
    expect(text).toContain("| shows | 2 | 1 | 1 | 0 | 0 | 0 | 2 |")
    expect(text).toContain("| nothing | 2 | 1 | 1 | 0 | 0 | 2 | 0 |")
    expect(text).toContain("| no label | 1 | 0 | 1 | 0 | 0 | 1 | 0 |")
    expect(text).toContain("agree on 2 of 4 (50%")
    expect(text).toContain("- Labels that say nothing shows: the check found 2 of 2")
    expect(text).toContain("- Labels that say focus shows: the check reported 0 of 2")
    expect(text).toContain("- Ids of labels the walk did not reach: 2")
    expect(reportText({ ...data, kinds: ["mdn"] })).not.toContain("against their labels")
  })

  test("lists the pages that have an expected outcome, one row for each load", () => {
    const text = sectionOf("Pages with an expected outcome")
    expect(text).toContain("| govuk | /corpus/govuk/tests/a.html | 1440x900 | failed | 1 | 1 | 1 |")
    expect(text).toContain("| govuk | /corpus/govuk/tests/a.html | 375x812-touch | failed | 8 | 1 | 0 |")
    expect(text).not.toContain("/cases/focus/c.html")
  })

  test("counts the findings by what their selectors name, and those that belong to no stop", () => {
    const text = sectionOf("Findings and their selectors")
    expect(text).toContain(
      "- Findings: 5. Their selectors name no element: 1; one element: 1; several: 2; cannot be read: 1",
    )
    expect(text).toContain("- Findings that belong to no stop: 4 (no stop among them: 3; several stops: 1)")
  })

  test("lists each stop that was missed, with the pixels and a cut markup", () => {
    const text = sectionOf("Missed (2)")
    expect(text).toContain("- govuk /corpus/govuk/tests/a.html 375x812-touch stop 0 `<a xxxxxxxx")
    expect(text).toContain(": 0 pixels")
    expect(text.split("`")[1]).toHaveLength(100)
  })

  test("lists reported, faint and unstable stops with the pixels, the box and both sides", () => {
    expect(sectionOf("Reported with no fault (2)")).toContain(
      '- cases /cases/focus/c.html 1440x900 stop 1 `<a class="s1">`: 8 pixels in a box of 20x10 at 3,4 (after 12, before 9)',
    )
    expect(sectionOf("Faint (1)")).toContain('stop 2 `<a class="s2">`: 2 pixels (after 2, before -)')
    expect(sectionOf("Unstable (1)")).toContain('stop 3 `<a class="s3">`: moving (10 shots focused, 3 shots after)')
  })

  test("lists where a label and the oracle differ and whether the check reported it", () => {
    const text = sectionOf("Where a label and the oracle differ (2)")
    expect(text).toContain(
      "- /cases/focus/c.html 1440x900 stop 0 `#n`: the label says shows, the oracle nothing (0 pixels); the check did not",
    )
    expect(text).toContain("stop 1 `#s`: the label says nothing, the oracle shows (8 pixels); the check reported it")
  })

  test("lists the findings that belong to no stop and the loads that did not run", () => {
    const orphans = sectionOf("Findings that belong to no stop (4)")
    expect(orphans).toContain("- cases /cases/focus/c.html 1440x900 `p`: names 5 elements, no stop among them")
    expect(orphans).toContain("`q`: names 2 elements, 2 stops among them")
    expect(orphans).toContain("`???`: is no valid selector, no stop among them")
    expect(sectionOf("Not run (1)")).toContain(
      "- mdn /corpus/mdn/m.html 1440x900: the check: load_failed: x; the walk: net::ERR",
    )
  })

  test("says None. under a heading with no line", () => {
    const empty = reportText({ ...data, kinds: ["govuk"], loads: [load("govuk", "/p", "1440x900", [])] })
    expect(empty).toContain("## Missed (0)\n\nNone.")
    expect(empty).toContain("## Not run (0)\n\nNone.")
    expect(empty).toContain("- Stops the oracle saw nothing on: the check found 0 of 0")
  })
})
