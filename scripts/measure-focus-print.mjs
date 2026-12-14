import { section } from "./measure-act-print.mjs"
import { shortRevision } from "./measure-corpora.mjs"
import { ORPHAN, OUTCOME, VERDICT, decidingCount, findingsSummary, labelDisagrees } from "./measure-focus-judge.mjs"
import { UNSTABLE } from "./measure-focus-oracle.mjs"
import { share, table } from "./measure-shared.mjs"

/** How many characters of a stop's markup a line of a list gives. */
const MARKUP_MAX = 100
/** What the report calls the written cases in its header. */
const CASES_NAME = "written cases"
/** The heads of the columns of the table by kind. */
const KIND_HEADERS = [
  ...[
    "Kind",
    "Pages",
    "Loads",
    "Stops",
    "In a frame",
    "In media controls",
    "Text field",
    "Past the limit",
    "Ambiguous",
    "Unstable",
  ],
  ...["Faint", "Compared", "Found", "Missed", "Reported with no fault", "Clean"],
]
/** The heads of the columns of the table of labels. */
const LABEL_HEADERS = [
  ...["Label", "Stops", "Oracle: shows", "Oracle: nothing", "Oracle: faint", "Oracle: unstable"],
  ...["Check reported", "Check did not"],
]
/** The heads of the columns of the table of pages with an expected outcome. */
const EXPECTS_HEADERS = ["Kind", "Page", "Viewport", "Expects", "Stops", "Oracle saw nothing on", "Check findings"]
/** The outcomes that say the check reported the stop. */
const REPORTED_IT = [OUTCOME.found, OUTCOME.reported]
/** The outcomes that say the check did not report the stop. */
const DID_NOT = [OUTCOME.missed, OUTCOME.clean]
/** What a cell of the table of expected outcomes says of a load that did not run. */
const NOT_RUN = "not run"

/** A stop's markup on one line, cut. */
const markupOf = (stop) => stop.markup.replace(/\s+/g, " ").slice(0, MARKUP_MAX)

/** The start of every line of a list about a stop of a load. */
const whereOf = (load, stop) => `${load.kind} ${load.page} ${load.viewport} stop ${stop.index} \`${markupOf(stop)}\``

/** The stops of every load, each with its load. */
const stopsOf = (loads) => loads.flatMap((load) => load.stops.map((stop) => ({ load, stop })))

/** The row of the table by kind for the loads of one kind (or `all`). */
function kindRow(name, loads) {
  const stops = stopsOf(loads).map(({ stop }) => stop)
  const n = (...outcomes) => stops.filter((stop) => outcomes.includes(stop.outcome)).length
  const compared = n(OUTCOME.found, OUTCOME.missed, OUTCOME.reported, OUTCOME.clean)
  const pages = new Set(loads.map((load) => `${load.kind} ${load.page}`)).size
  return [
    ...[
      name,
      pages,
      loads.length,
      stops.length,
      n(OUTCOME.frame),
      n(OUTCOME.media),
      n(OUTCOME.text),
      n(OUTCOME.pastLimit),
    ],
    ...[n(OUTCOME.ambiguous), n(OUTCOME.unstable), n(OUTCOME.faint), compared],
    ...[n(OUTCOME.found), n(OUTCOME.missed), n(OUTCOME.reported), n(OUTCOME.clean)],
  ]
}

/**
 * The two share lines of a group of loads. For a kind (`prefix`) they begin with its name, and are none when no stop
 * of it was compared.
 */
function shareLines(loads, prefix) {
  const stops = stopsOf(loads).map(({ stop }) => stop)
  const n = (outcome) => stops.filter((stop) => stop.outcome === outcome).length
  const [found, missed, reported, clean] = [OUTCOME.found, OUTCOME.missed, OUTCOME.reported, OUTCOME.clean].map(n)
  if (prefix !== undefined && found + missed + reported + clean === 0) return []
  const [lead, noun] = prefix === undefined ? ["", "Stops"] : [`${prefix}: `, "stops"]
  return [
    `- ${lead}${noun} the oracle saw nothing on: the check found ${share(found, found + missed)}`,
    `- ${lead}${noun} that show focus: the check reported ${share(reported, reported + clean)}`,
  ]
}

/** The table by kind of page, a row for each kind measured and one for all, and the share lines. */
function byKind(data) {
  const ofKind = (kind) => data.loads.filter((load) => load.kind === kind)
  const rows = data.kinds.map((kind) => kindRow(kind, ofKind(kind)))
  const lines = [...shareLines(data.loads), ...data.kinds.flatMap((kind) => shareLines(ofKind(kind), kind))]
  return [table(KIND_HEADERS, [...rows, kindRow("all", data.loads)]), "", ...lines].join("\n")
}

/** The table of the written cases' labels against what the pixels say, and the lines under it. */
function labelsSection(loads) {
  const cases = loads.filter((load) => load.kind === "cases")
  const stops = stopsOf(cases).filter(({ stop }) => stop.oracle !== null)
  const groups = [
    ["shows", stops.filter(({ stop }) => stop.label === true)],
    ["nothing", stops.filter(({ stop }) => stop.label === false)],
    ["no label", stops.filter(({ stop }) => stop.label === null)],
  ]
  const count = (group, test) => group.filter(({ stop }) => test(stop)).length
  const rows = groups.map(([name, group]) => [
    ...[name, group.length],
    ...[VERDICT.shows, VERDICT.nothing, VERDICT.faint, VERDICT.unstable].map((verdict) =>
      count(group, (stop) => stop.oracle === verdict),
    ),
    ...[REPORTED_IT, DID_NOT].map((outcomes) => count(group, (stop) => outcomes.includes(stop.outcome))),
  ])
  const decided = stops.filter(
    ({ stop }) => stop.label !== null && [VERDICT.shows, VERDICT.nothing].includes(stop.oracle),
  )
  const agree = decided.filter(({ stop }) => !labelDisagrees(stop)).length
  const reportedOf = (label) => {
    const group = stops.filter(({ stop }) => stop.label === label)
    const compared = count(group, (stop) => [...REPORTED_IT, ...DID_NOT].includes(stop.outcome))
    return share(
      count(group, (stop) => REPORTED_IT.includes(stop.outcome)),
      compared,
    )
  }
  const unreached = cases.reduce((sum, load) => sum + load.unreached.length, 0)
  return [
    "## The written cases against their labels",
    "",
    table(LABEL_HEADERS, rows),
    "",
    `- The labels and the oracle agree on ${share(agree, decided.length)} of the labelled stops the oracle decided`,
    `- Labels that say nothing shows: the check found ${reportedOf(false)}`,
    `- Labels that say focus shows: the check reported ${reportedOf(true)}`,
    `- Ids of labels the walk did not reach: ${unreached}`,
  ].join("\n")
}

/** The table of the pages that have an expected outcome, a row for each load. */
function expectsSection(loads) {
  const rows = loads
    .filter((load) => load.expects !== undefined)
    .map((load) => {
      const ran = load.walk.ran
      const nothing = load.stops.filter((stop) => stop.oracle === VERDICT.nothing).length
      return [
        ...[load.kind, load.page, load.viewport, load.expects],
        ...[ran ? load.stops.length : NOT_RUN, ran ? nothing : NOT_RUN, load.check.ran ? load.check.findings : NOT_RUN],
      ]
    })
  return ["## Pages with an expected outcome", "", table(EXPECTS_HEADERS, rows)].join("\n")
}

/** The two lines of how the findings' selectors read, and which findings belong to no stop. */
function findingsSection(loads) {
  const found = findingsSummary(loads)
  const several = found.orphans.filter((one) => one.why === ORPHAN.several).length
  return [
    "## Findings and their selectors",
    "",
    `- Findings: ${found.total}. Their selectors name no element: ${found.none}; one element: ${found.one}; several: ${found.several}; cannot be read: ${found.unreadable}`,
    `- Findings that belong to no stop: ${found.orphans.length} (no stop among them: ${found.orphans.length - several}; several stops: ${several})`,
  ].join("\n")
}

/** How a count and a box read on a line of a list: the pixels of a box at a place, with the counts of both sides. */
function pixelsText(stop) {
  const { pixels, box } = stop
  const count = decidingCount(pixels)
  const place = box === null ? "" : ` in a box of ${box[2]}x${box[3]} at ${box[0]},${box[1]}`
  return `${count} pixels${place} (after ${pixels.after}, before ${pixels.before ?? "-"})`
}

/** The lists of stops by outcome, of the labels that differ, of findings that belong to no stop and of loads not run. */
function listSections(loads) {
  const stops = stopsOf(loads)
  const withOutcome = (outcome) => stops.filter(({ stop }) => stop.outcome === outcome)
  const lines = (outcome, text) =>
    withOutcome(outcome).map(({ load, stop }) => `- ${whereOf(load, stop)}: ${text(stop)}`)
  const labelled = stops.filter(({ stop }) => labelDisagrees(stop))
  const said = (stop) => (stop.label ? "shows" : "nothing")
  const check = (stop) =>
    REPORTED_IT.includes(stop.outcome)
      ? "reported it"
      : DID_NOT.includes(stop.outcome)
        ? "did not"
        : `was not compared (${stop.outcome})`
  const orphans = findingsSummary(loads).orphans
  const notRun = loads.filter((load) => !load.check.ran || !load.walk.ran)
  const why = (side) => (side.ran ? "ran" : side.why)
  return [
    section(
      "Missed",
      lines(OUTCOME.missed, (stop) => `${decidingCount(stop.pixels)} pixels`),
    ),
    section("Reported with no fault", lines(OUTCOME.reported, pixelsText)),
    section("Faint", lines(OUTCOME.faint, pixelsText)),
    section(
      "Unstable",
      lines(OUTCOME.unstable, (stop) =>
        stop.unstable === UNSTABLE.moving
          ? `moving (${stop.shots[0]} shots focused, ${stop.shots[1]} shots after)`
          : `${stop.unstable}`,
      ),
    ),
    section(
      "Where a label and the oracle differ",
      labelled.map(({ load, stop }) => {
        const where = `${load.page} ${load.viewport} stop ${stop.index} \`#${stop.id}\``
        return `- ${where}: the label says ${said(stop)}, the oracle ${stop.oracle} (${decidingCount(stop.pixels)} pixels); the check ${check(stop)}`
      }),
    ),
    section(
      "Findings that belong to no stop",
      orphans.map(({ load, finding }) => {
        const named = finding.named === null ? "is no valid selector" : `names ${finding.named} elements`
        const among = finding.stops.length === 0 ? "no stop" : `${finding.stops.length} stops`
        return `- ${load.kind} ${load.page} ${load.viewport} \`${finding.selector}\`: ${named}, ${among} among them`
      }),
    ),
    section(
      "Not run",
      notRun.map(
        (load) =>
          `- ${load.kind} ${load.page} ${load.viewport}: the check: ${why(load.check)}; the walk: ${why(load.walk)}`,
      ),
    ),
  ]
}

/** The header: what was measured, with which engine, how, and what a stop that shows focus is. */
function headerOf(data) {
  const pages = data.kinds.map((kind) =>
    kind === "cases" ? CASES_NAME : `${kind} ${shortRevision({ revision: data.corpora[kind] })}`,
  )
  return [
    "# The focus check against what the pixels show",
    "",
    `- Engine: Chromium ${data.engine.browser}`,
    `- Pages: ${pages.join(", ")}`,
    `- Each page walked with Tab at ${data.viewports.join(" and at ")} in the ${data.scheme} scheme, reduced motion asked for, requests to other hosts stopped`,
    `- A stop shows focus when at least ${data.minPixels} pixels of the viewport differ from the image before it got focus and from the image after it lost it`,
  ].join("\n")
}

/**
 * The whole report from `data`: the `engine`, the `corpora` (the full revision of each corpus measured), the `kinds`
 * measured, the `viewports`, the `scheme`, `minPixels` and the `loads` (see `loadRecord`).
 */
export function reportText(data) {
  return [
    headerOf(data),
    ["## By kind of page", "", byKind(data)].join("\n"),
    ...(data.kinds.includes("cases") ? [labelsSection(data.loads)] : []),
    expectsSection(data.loads),
    findingsSection(data.loads),
    ...listSections(data.loads),
  ].join("\n\n")
}
