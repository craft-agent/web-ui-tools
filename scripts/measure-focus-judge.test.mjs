import { describe, expect, test } from "bun:test"
import {
  CHECK_STOP_LIMIT,
  MIN_PIXELS,
  OUTCOME,
  checkSideOf,
  decidingCount,
  findingsSummary,
  isNoise,
  labelDisagrees,
  loadRecord,
  outcomesOf,
  resolved,
  verdictOf,
} from "./measure-focus-judge.mjs"

const pixels = (after, before = null, both = null) => ({ after, before, both })

describe("verdictOf", () => {
  test("is unstable whatever the counts say", () => {
    expect(verdictOf(pixels(900, 900, 900), true)).toBe("unstable")
    expect(verdictOf(pixels(null, null, null), true)).toBe("unstable")
  })

  test("without a before, decides by the pixels that differ from after", () => {
    expect(verdictOf(pixels(0), false)).toBe("nothing")
    expect(verdictOf(pixels(1), false)).toBe("faint")
    expect(verdictOf(pixels(MIN_PIXELS - 1), false)).toBe("faint")
    expect(verdictOf(pixels(MIN_PIXELS), false)).toBe("shows")
    expect(verdictOf(pixels(5000), false)).toBe("shows")
  })

  test("with a before, decides by the pixels that differ from both", () => {
    expect(verdictOf(pixels(50, 50, 0), false)).toBe("nothing")
    expect(verdictOf(pixels(50, 50, 4), false)).toBe("faint")
    expect(verdictOf(pixels(0, 50, 5), false)).toBe("shows")
    expect(verdictOf(pixels(0, 0, 0), false)).toBe("nothing")
  })

  test("names the count that decides", () => {
    expect(decidingCount(pixels(7))).toBe(7)
    expect(decidingCount(pixels(7, 8, 3))).toBe(3)
  })
})

describe("isNoise", () => {
  test("is true below MIN_PIXELS differing pixels and false from MIN_PIXELS on", () => {
    expect(isNoise(0)).toBe(true)
    expect(isNoise(MIN_PIXELS - 1)).toBe(true)
    expect(isNoise(4)).toBe(true)
    expect(isNoise(MIN_PIXELS)).toBe(false)
    expect(isNoise(5)).toBe(false)
    expect(isNoise(757)).toBe(false)
  })
})

describe("checkSideOf", () => {
  const found = (page, viewport, extra = {}) => ({
    check: "focus",
    rule: "no_focus_indicator",
    page,
    viewport,
    ...extra,
  })
  const result = {
    findings: [
      found("p1", "1440x900", { selector: "a.x", excerpt: "<a class=x>" }),
      found("p1", "375x812-touch", { selector: "b" }),
      { check: "accessibility", page: "p1", viewport: "1440x900", selector: "img" },
      found("p2", "1440x900", { selector: "c" }),
      found("p1", "1440x900", { selector: "d", excerpt: "<d>" }),
    ],
    not_run: [],
  }

  test("reads the focus findings of the page and the viewport, in the result's order", () => {
    const side = checkSideOf({ result }, "p1", "1440x900")
    expect(side).toEqual({
      ran: true,
      findings: [
        { selector: "a.x", excerpt: "<a class=x>" },
        { selector: "d", excerpt: "<d>" },
      ],
      stop_limit: false,
      frames: false,
    })
    expect(checkSideOf({ result }, "p1", "375x812-touch").findings).toEqual([{ selector: "b", excerpt: "" }])
  })

  test("sees the stop limit of the focus check and the frames left out, of this load only", () => {
    const not_run = [
      { page: "p1", viewport: "1440x900", check: "focus", reason: "stop_limit" },
      { page: "p1", viewport: "1440x900", reason: "frames_not_checked" },
      { page: "p1", viewport: "1440x900", check: "accessibility", reason: "undecided", rule: "color-contrast" },
      { page: "p2", viewport: "375x812-touch", check: "focus", reason: "stop_limit" },
    ]
    const side = checkSideOf({ result: { ...result, not_run } }, "p1", "1440x900")
    expect(side).toMatchObject({ ran: true, stop_limit: true, frames: true })
    const other = checkSideOf({ result: { ...result, not_run } }, "p1", "375x812-touch")
    expect(other).toMatchObject({ ran: true, stop_limit: false, frames: false })
  })

  test("did not run for a reason of the load or of the focus check, with its detail", () => {
    const run = (entry) => checkSideOf({ result: { ...result, not_run: [entry] } }, "p1", "1440x900")
    expect(run({ page: "p1", viewport: "1440x900", reason: "load_failed", detail: "net::ERR" })).toMatchObject({
      ran: false,
      why: "load_failed: net::ERR",
    })
    expect(run({ page: "p1", viewport: "1440x900", check: "focus", reason: "check_failed" })).toMatchObject({
      ran: false,
      why: "check_failed",
    })
  })

  test("ignores a stop of another check, page or viewport", () => {
    const run = (entry) => checkSideOf({ result: { ...result, not_run: [entry] } }, "p1", "1440x900")
    expect(run({ page: "p1", viewport: "1440x900", check: "images", reason: "check_failed" }).ran).toBe(true)
    expect(run({ page: "p2", viewport: "1440x900", reason: "load_failed" }).ran).toBe(true)
    expect(run({ page: "p1", viewport: "375x812-touch", reason: "load_failed" }).ran).toBe(true)
  })

  test("did not run when the call failed, gave nothing or was cut", () => {
    expect(checkSideOf({ failed: "bad_page: no" }, "p1", "1440x900")).toMatchObject({ ran: false, why: "bad_page: no" })
    expect(checkSideOf(undefined, "p1", "1440x900")).toMatchObject({ ran: false, why: "no answer" })
    expect(checkSideOf({ result, cut: true }, "p1", "1440x900")).toMatchObject({
      ran: false,
      why: "the result was cut",
      findings: [],
    })
  })
})

const stop = (index, oracle, extra = {}) => ({ index, id: "", kind: "plain", oracle, ...extra })
const ran = { ran: true, stop_limit: false }
const finding = (...stops) => resolved({ selector: "x", excerpt: "" }, { named: stops.length, stops })

describe("resolved", () => {
  test("belongs to the one stop among the elements its selector names", () => {
    expect(finding(3)).toMatchObject({ named: 1, stops: [3], belongs: 3 })
    expect(resolved({ selector: "a" }, { named: 9, stops: [4] }).belongs).toBe(4)
  })

  test("belongs to none when no stop or several stops are among them", () => {
    expect(resolved({ selector: "a" }, { named: 5, stops: [] }).belongs).toBeNull()
    expect(finding(1, 2).belongs).toBeNull()
    expect(resolved({ selector: "a" })).toMatchObject({ named: null, stops: [], belongs: null })
  })
})

describe("outcomesOf", () => {
  const outcome = (one, check = ran, findings = []) => outcomesOf([one], check, findings)[0]

  test("sorts a stop that shows nothing or shows focus by whether a finding belongs to it", () => {
    expect(outcome(stop(0, "nothing"), ran, [finding(0)])).toBe(OUTCOME.found)
    expect(outcome(stop(0, "nothing"), ran, [finding(1)])).toBe(OUTCOME.missed)
    expect(outcome(stop(0, "shows"), ran, [finding(0)])).toBe(OUTCOME.reported)
    expect(outcome(stop(0, "shows"))).toBe(OUTCOME.clean)
  })

  test("takes a stop apart when its verdict is faint or unstable", () => {
    expect(outcome(stop(0, "faint"), ran, [finding(0)])).toBe(OUTCOME.faint)
    expect(outcome(stop(0, "unstable"))).toBe(OUTCOME.unstable)
  })

  test("takes a stop apart that is one of several a finding's selector names", () => {
    const stops = [stop(0, "nothing"), stop(1, "nothing"), stop(2, "nothing")]
    expect(outcomesOf(stops, ran, [finding(0, 1)])).toEqual([OUTCOME.ambiguous, OUTCOME.ambiguous, OUTCOME.missed])
    expect(outcomesOf(stops, ran, [finding(0, 1), finding(2)])[2]).toBe(OUTCOME.found)
  })

  test("takes a stop of a frame, a media element's controls or a text field apart, and one past the limit only when it stopped", () => {
    expect(outcome(stop(0, null, { kind: "frame" }))).toBe(OUTCOME.frame)
    expect(outcome(stop(0, null, { kind: "media" }))).toBe("apart: media")
    expect(outcome(stop(0, "shows", { kind: "text" }))).toBe(OUTCOME.text)
    const limited = { ran: true, stop_limit: true }
    expect(outcome(stop(CHECK_STOP_LIMIT - 1, "nothing"), limited)).toBe(OUTCOME.missed)
    expect(outcome(stop(CHECK_STOP_LIMIT, "nothing"), limited)).toBe(OUTCOME.pastLimit)
    expect(outcome(stop(CHECK_STOP_LIMIT, "nothing"))).toBe(OUTCOME.missed)
  })

  test("is not run, before anything else, when the check did not run", () => {
    const stopped = { ran: false, stop_limit: false }
    expect(outcome(stop(0, null, { kind: "frame" }), stopped)).toBe(OUTCOME.notRun)
    expect(outcome(stop(0, null, { kind: "media" }), stopped)).toBe(OUTCOME.notRun)
    expect(outcome(stop(0, "shows", { kind: "text" }), stopped)).toBe(OUTCOME.notRun)
  })

  test("keeps the order: frame, media, text, past the limit, ambiguous, unstable, faint", () => {
    const limited = { ran: true, stop_limit: true }
    const many = [finding(70, 71)]
    const at = (kind, index, oracle) => outcome(stop(index, oracle, { kind }), limited, many)
    expect(at("frame", 70, null)).toBe(OUTCOME.frame)
    expect(at("media", 70, null)).toBe(OUTCOME.media)
    expect(at("text", 70, "nothing")).toBe(OUTCOME.text)
    expect(at("plain", 70, "nothing")).toBe(OUTCOME.pastLimit)
    expect(at("plain", 5, "nothing")).toBe(OUTCOME.missed)
    expect(outcome(stop(1, "unstable"), ran, [finding(1, 2)])).toBe(OUTCOME.ambiguous)
    expect(outcome(stop(1, "unstable"), ran, [finding(1)])).toBe(OUTCOME.unstable)
  })
})

describe("labelDisagrees", () => {
  test("is true when the label says focus shows and nothing does, or the reverse", () => {
    expect(labelDisagrees({ label: true, oracle: "nothing" })).toBe(true)
    expect(labelDisagrees({ label: false, oracle: "shows" })).toBe(true)
    expect(labelDisagrees({ label: true, oracle: "shows" })).toBe(false)
    expect(labelDisagrees({ label: false, oracle: "nothing" })).toBe(false)
    expect(labelDisagrees({ label: true, oracle: "faint" })).toBe(false)
    expect(labelDisagrees({ label: null, oracle: "shows" })).toBe(false)
  })
})

describe("loadRecord", () => {
  const page = { kind: "cases", page: "/cases/focus/a.html", expects: "failed" }
  const walkedStops = [
    { index: 0, id: "one", kind: "plain", oracle: "nothing" },
    { index: 1, id: "two", kind: "plain", oracle: "shows" },
    { index: 2, id: "", kind: "plain", oracle: "shows" },
  ]
  const walked = { ran: true, stops: walkedStops, ended: "left", still: true, matches: [{ named: 1, stops: [0] }] }
  const check = { ran: true, findings: [{ selector: "a", excerpt: "<a>" }], stop_limit: false, frames: false }
  const labels = [
    { id: "one", shows: false },
    { id: "two", shows: true },
    { id: "gone", shows: true },
  ]

  test("joins the stops with their labels and outcomes, and the findings with where they belong", () => {
    const record = loadRecord({ page, viewport: "1440x900", check, walked, labels })
    expect(record).toMatchObject({
      kind: "cases",
      expects: "failed",
      walk: { ran: true, stops: 3, ended: "left", still: true },
      check: { ran: true, findings: 1, stop_limit: false, frames: false },
      unreached: ["gone"],
    })
    expect(record.stops.map((one) => [one.label, one.outcome])).toEqual([
      [false, OUTCOME.found],
      [true, OUTCOME.clean],
      [null, OUTCOME.clean],
    ])
    expect(record.findings).toEqual([{ selector: "a", excerpt: "<a>", named: 1, stops: [0], belongs: 0 }])
  })

  test("gives no stops and says why when the walk did not run, and leaves the findings unresolved", () => {
    const record = loadRecord({
      page: { kind: "mdn", page: "/p" },
      viewport: "v",
      check,
      walked: { ran: false, why: "boom" },
    })
    expect(record.walk).toEqual({ ran: false, why: "boom" })
    expect(record.stops).toEqual([])
    expect(record.findings).toEqual([{ selector: "a", excerpt: "<a>" }])
    expect("expects" in record).toBe(false)
  })

  test("keeps why the check did not run, and every stop is then not run", () => {
    const stopped = { ...check, ran: false, why: "load_failed", findings: [] }
    const record = loadRecord({ page, viewport: "v", check: stopped, walked, labels })
    expect(record.check).toEqual({ ran: false, why: "load_failed", findings: 0, stop_limit: false, frames: false })
    expect(record.stops.every((one) => one.outcome === OUTCOME.notRun)).toBe(true)
  })
})

describe("findingsSummary", () => {
  const load = (findings, ranWalk = true) => ({ page: "/p", walk: { ran: ranWalk }, findings })
  const of = (named, stops) => resolved({ selector: "s" }, { named, stops })

  test("counts the elements the selectors name and lists the findings that belong to no stop", () => {
    const loads = [
      load([of(null, []), of(0, []), of(1, [2]), of(7, [1]), of(7, []), of(3, [1, 2])]),
      load([of(2, [])], false),
    ]
    const summary = findingsSummary(loads)
    expect(summary).toMatchObject({ total: 6, unreadable: 1, none: 1, one: 1, several: 3 })
    expect(summary.orphans.map((one) => one.why)).toEqual(["no stop", "no stop", "no stop", "several stops"])
  })
})
