import { section } from "./measure-act-print.mjs"
import { shortRevision } from "./measure-corpora.mjs"
import { SCHEME } from "./measure-load.mjs"
import { ANSWER_CHECKS, LEAST_RAN, OUTCOME, differingChecks } from "./measure-repeat-answers.mjs"
import { SHOT } from "./measure-repeat-outcome.mjs"
import { viewportsOf } from "./measure-repeat-pages.mjs"
import { share, table } from "./measure-shared.mjs"

/** The heads of the columns of the table of checks, around the column of each check. */
const CHECK_HEADERS = [
  ["Kind", "Pages", "Loads", "Not run in a pass"],
  ["Differ in any check", "Differ again alone"],
]
/** The heads of the columns of the table of screenshots. */
const SHOT_HEADERS = [
  ...["Kind", "Loads", "Same", "Changed", "Changed again alone"],
  ...["Saved once only", "Could not be compared", "Not run"],
]
/** The heads of the columns of the table of times. */
const TIME_HEADERS = [
  ...["Kind", "Loads in the call", "Calls"],
  ...["Middle seconds", "Slowest seconds", "Middle seconds a load"],
]
/** The row that sums up every kind. */
const ALL = "all"
/** How many decimals of a second the table of times gives. */
const SECOND_DIGITS = 2
/** What a cell that has nothing to give says. */
const NONE = "-"
/** The name of a part in the report's header. */
const PART_NAMES = { checks: "checks", shots: "screenshots", time: "time" }

/** The start of every line of a list about a load. */
const whereOf = (load) => `${load.kind} ${load.page} ${load.viewport}`

/** The loads of a kind, or all of them. */
const ofKind = (records, kind) => (kind === ALL ? records : records.filter((record) => record.kind === kind))

/** The kinds of the records, in the order they are first met, then `all`. */
const kindsOf = (records) => [...new Set(records.map((record) => record.kind)), ALL]

/** Whether a load of the checks differs in some check, in its first passes or alone. */
const differsIn = (comparison) => comparison !== undefined && differingChecks(comparison).length > 0

/** The middle of a list of numbers: the middle one, or the mean of the two middle ones. */
function middleOf(values) {
  const sorted = [...values].sort((one, other) => one - other)
  const half = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

/** A number of seconds as the table gives it. */
const secondsText = (seconds) => seconds.toFixed(SECOND_DIGITS)

/** The row of the table of checks for the loads of one kind. */
function checkRow(kind, records) {
  const count = (test) => records.filter(test).length
  return [
    ...[kind, new Set(records.map((record) => record.page)).size, records.length],
    count((record) => record.answers.some((answer) => !answer.ran)),
    ...ANSWER_CHECKS.map((check) => count((record) => record.comparison.checks[check].outcome === OUTCOME.differs)),
    count((record) => differsIn(record.comparison)),
    count((record) => differsIn(record.alone?.comparison)),
  ]
}

/** The table of checks and the line of the share of loads that differ. */
function checksTable(records) {
  const rows = kindsOf(records).map((kind) => checkRow(kind, ofKind(records, kind)))
  const compared = records.filter((record) => record.comparison.ran >= LEAST_RAN)
  const differing = compared.filter((record) => differsIn(record.comparison))
  return [
    table([...CHECK_HEADERS[0], ...ANSWER_CHECKS, ...CHECK_HEADERS[1]], rows),
    "",
    `- Loads that differ in any check, of those that ran in two passes or more: ${share(differing.length, compared.length)}`,
  ].join("\n")
}

/** The table of screenshots, a row for each kind and one for all, and the line of the share of loads that changed. */
function shotsTable(records) {
  const rows = kindsOf(records).map((kind) => {
    const loads = ofKind(records, kind)
    const count = (outcome) => loads.filter((load) => load.outcome.outcome === outcome).length
    const again = loads.filter((load) => load.alone?.outcome === SHOT.changed).length
    const rest = [SHOT.once, SHOT.failed, SHOT.notRun].map(count)
    return [kind, loads.length, count(SHOT.same), count(SHOT.changed), again, ...rest]
  })
  const same = records.filter((load) => load.outcome.outcome === SHOT.same).length
  const changed = records.filter((load) => load.outcome.outcome === SHOT.changed).length
  return [
    table(SHOT_HEADERS, rows),
    "",
    `- Loads that changed, of those whose two screenshots were compared: ${share(changed, same + changed)}`,
  ].join("\n")
}

/** The table of times, a row for each kind and number of loads in a call, and the line of the slowest call. */
function timeTable(calls) {
  const rows = []
  for (const kind of [...new Set(calls.map((call) => call.kind))]) {
    const loads = [...new Set(calls.filter((call) => call.kind === kind).map((call) => call.loads))]
    for (const count of loads.sort((one, other) => one - other)) {
      const ran = calls.filter((call) => call.kind === kind && call.loads === count && call.ran)
      const seconds = ran.map((call) => call.seconds)
      rows.push([
        ...[kind, count, ran.length],
        ...(ran.length === 0
          ? [NONE, NONE, NONE]
          : [
              secondsText(middleOf(seconds)),
              secondsText(Math.max(...seconds)),
              secondsText(middleOf(ran.map((call) => call.seconds / call.loads))),
            ]),
      ])
    }
  }
  const ran = calls.filter((call) => call.ran)
  const slowest = ran.reduce(
    (most, call) => (most === undefined || call.seconds > most.seconds ? call : most),
    undefined,
  )
  const notRun = calls.length - ran.length
  return [
    table(TIME_HEADERS, rows),
    "",
    slowest === undefined
      ? "- Slowest call of all: no call ran"
      : `- Slowest call of all: ${slowest.kind}, ${slowest.loads} loads, ${secondsText(slowest.seconds)} seconds`,
    ...(notRun > 0 ? [`- Calls that did not run: ${notRun}`] : []),
  ].join("\n")
}

/** What the run alone of a load of the checks says, in a few words. */
function aloneOfChecks(alone) {
  if (alone === null || alone.comparison.ran < LEAST_RAN) return "not run"
  const checks = differingChecks(alone.comparison)
  return checks.length > 0 ? `differs again in ${checks.join(", ")}` : "same"
}

/** The list of loads whose answers differ: each with the lines not every pass holds, check by check. */
function differingSection(records) {
  const items = records
    .filter((record) => differsIn(record.comparison))
    .map((record) => {
      const lines = differingChecks(record.comparison).flatMap((check) =>
        record.comparison.checks[check].differing.map(
          (one) => `  - ${check}: ${one.line} — ${one.held} of ${record.comparison.ran} passes`,
        ),
      )
      return [`- ${whereOf(record)} — alone: ${aloneOfChecks(record.alone)}`, ...lines].join("\n")
    })
  return section("Loads whose answers differ", items)
}

/** What the pair saved alone says of a load that changed. */
function aloneOfShots(alone) {
  if (alone === null) return "not saved alone"
  if (alone.outcome === SHOT.changed) return `changed again (${alone.changed_pixels} of ${alone.pixels} pixels)`
  if (alone.outcome === SHOT.same) return "same"
  if (alone.outcome === SHOT.once) return `a file in the ${alone.in} folder only`
  return `${alone.outcome}: ${[alone.why].flat().join("; ")}`
}

/** The size of an image as a line gives it. */
const sizeText = ({ width, height }) => `${width}x${height}`

/** The lists of the screenshots: pairs that changed, files saved once only, pairs that could not be compared. */
function shotSections(records) {
  const of = (outcome) => records.filter((load) => load.outcome.outcome === outcome)
  return [
    section(
      "Pairs of screenshots that changed",
      of(SHOT.changed).map(
        (load) =>
          `- ${whereOf(load)} — ${load.outcome.changed_pixels} of ${load.outcome.pixels} pixels; sizes ${sizeText(load.outcome.baseline)} and ${sizeText(load.outcome.current)}; saved alone: ${aloneOfShots(load.alone)}`,
      ),
    ),
    section(
      "Saved once only",
      of(SHOT.once).map((load) => `- ${whereOf(load)}: a file in the ${load.outcome.in} folder only`),
    ),
    section(
      "Could not be compared",
      of(SHOT.failed).map((load) => `- ${whereOf(load)}: ${load.outcome.why}`),
    ),
  ]
}

/** The lines of what did not run: loads of the checks with a pass that gave no answer, loads with no screenshot, calls timed. */
function notRunLines(data) {
  const checks = (data.checks ?? [])
    .filter((record) => record.answers.some((answer) => !answer.ran))
    .map((record) => {
      const why = [...new Set(record.answers.filter((answer) => !answer.ran).map((answer) => answer.why))]
      return `- ${whereOf(record)}: the checks ran in ${record.comparison.ran} of ${record.comparison.passes} passes: ${why.join("; ")}`
    })
  const shots = (data.shots ?? [])
    .filter((load) => load.outcome.outcome === SHOT.notRun)
    .map((load) => `- ${whereOf(load)}: the screenshots: ${load.outcome.why.join("; ")}`)
  const time = (data.time ?? [])
    .filter((call) => !call.ran)
    .map((call) => `- time of a call of ${call.loads} loads on ${call.kind}: ${call.why}`)
  return [...checks, ...shots, ...time]
}

/** The header: what was measured, with which browser, how many times and how. */
function headerOf(data) {
  const { browser } = data
  const corpora = Object.entries(data.corpora).map(([name, revision]) => `${name} ${shortRevision({ revision })}`)
  const pages = data.kinds.map((kind) => `${kind} ${data.pages[kind] ?? 0}`)
  const viewports = data.kinds.map((kind) => `${kind} at ${viewportsOf(kind).join(" and at ")}`)
  return [
    "# Whether a check and its screenshots repeat",
    "",
    `- Browser: ${browser.version === undefined ? "not known" : `Chromium ${browser.version}`} (from ${browser.source})`,
    `- Corpora: ${corpora.length > 0 ? corpora.join(", ") : "none"}`,
    `- Pages: ${pages.join(", ")}`,
    `- Passes: ${data.passes}; calls at once: ${data.jobs}; parts: ${data.parts.map((part) => PART_NAMES[part]).join(", ")}`,
    `- Loaded in the ${SCHEME} scheme, reduced motion asked for, requests to other hosts stopped: ${viewports.join("; ")}`,
  ].join("\n")
}

/**
 * The whole report from `data`: the `browser` (`{ version, source }`, the version and what it was read from), the
 * `corpora` (the full revision of each corpus measured), the `kinds` measured and `pages`, how many of each, the
 * `passes`, the `jobs` and the `parts` run, then what each part gave: `checks` and `shots`, the records of
 * their loads, and `time`, the timed calls. A part that was not run is none.
 */
export function reportText(data) {
  const parts = []
  if (data.checks) parts.push(["## Checks", "", checksTable(data.checks)].join("\n"))
  if (data.shots) parts.push(["## Screenshots", "", shotsTable(data.shots)].join("\n"))
  if (data.time) parts.push(["## The time of a call", "", timeTable(data.time)].join("\n"))
  return [
    headerOf(data),
    ...parts,
    ...(data.checks ? [differingSection(data.checks)] : []),
    ...(data.shots ? shotSections(data.shots) : []),
    section("Not run", notRunLines(data)),
  ].join("\n\n")
}
