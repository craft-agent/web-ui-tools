import { whyOf } from "./measure-act-cases.mjs"

/**
 * How many pixels of the viewport must differ while a stop holds focus for it to show focus. Measured in this
 * browser: a pixel of a ring can stay on screen after its element lost focus until the next repaint, so an image
 * taken after a blur can differ from the page with nothing focused by a pixel, and one image is not enough.
 */
export const MIN_PIXELS = 5
/** How many stops the check's walk visits at most; the stops of a walk from this index on are past its limit. */
export const CHECK_STOP_LIMIT = 60

/** What the pixels say of a stop. */
export const VERDICT = { nothing: "nothing", faint: "faint", shows: "shows", unstable: "unstable" }
/** What a stop comes to: counted, or apart for a stated reason, or not run. */
export const OUTCOME = {
  notRun: "not_run",
  frame: "apart: frame",
  media: "apart: media",
  text: "apart: text",
  pastLimit: "apart: past_limit",
  ambiguous: "apart: ambiguous",
  unstable: "apart: unstable",
  faint: "apart: faint",
  found: "found",
  missed: "missed",
  reported: "reported",
  clean: "clean",
}

/** The check whose findings are read. */
const FOCUS = "focus"
/** The reason of a `not_run` entry that says the focus walk stopped at its limit. */
const STOP_LIMIT = "stop_limit"
/** The reasons of `not_run` entries that do not stop the check from running. */
const KEEPS_RUNNING = new Set(["undecided", "frames_not_checked", STOP_LIMIT])
/** Why a finding belongs to no stop: its selector names none, or several. */
export const ORPHAN = { none: "no stop", several: "several stops" }
/** What a finding of the check says of the elements its selector names, before it is resolved. */
const NO_MATCH = { named: null, stops: [] }

/** Whether a count of pixels that differ between two shots in a row is repaint noise: fewer than `MIN_PIXELS`. */
export function isNoise(count) {
  return count < MIN_PIXELS
}

/** The count that decides a stop: the pixels that differ from both neighbours when it has a `before`, else from `after`. */
export function decidingCount({ after, before, both }) {
  return before === null ? after : both
}

/** What the pixels say: `unstable` when the images cannot be trusted, else by the deciding count `nothing`, `faint` or `shows`. */
export function verdictOf(pixels, unstable) {
  if (unstable) return VERDICT.unstable
  const count = decidingCount(pixels)
  if (count === 0) return VERDICT.nothing
  return count < MIN_PIXELS ? VERDICT.faint : VERDICT.shows
}

/**
 * The check's side of one load, from what `checkPages` gave for the page `name` and the `viewport`: `ran` and, when it
 * did not, `why`; the `findings` of the focus check, each `{ selector, excerpt }`; and whether the walk reached its
 * limit (`stop_limit`) or left frames out (`frames`). A call that failed or a result still cut did not run, and neither
 * did a load a `not_run` entry stopped, whatever the entry's check.
 */
export function checkSideOf(entry, name, viewport) {
  const none = { findings: [], stop_limit: false, frames: false }
  if (entry?.failed !== undefined) return { ran: false, why: entry.failed, ...none }
  if (entry?.result === undefined) return { ran: false, why: "no answer", ...none }
  if (entry.cut) return { ran: false, why: "the result was cut", ...none }
  const mine = (one) => one.page === name && one.viewport === viewport
  const notRun = (entry.result.not_run ?? []).filter(mine)
  const stopped = notRun.find(
    (one) => !KEEPS_RUNNING.has(one.reason) && (one.check === undefined || one.check === FOCUS),
  )
  const findings = (entry.result.findings ?? [])
    .filter((one) => mine(one) && one.check === FOCUS)
    .map((one) => ({ selector: one.selector ?? null, excerpt: one.excerpt ?? "" }))
  return {
    ran: stopped === undefined,
    ...(stopped && { why: whyOf(stopped) }),
    findings,
    stop_limit: notRun.some((one) => one.check === FOCUS && one.reason === STOP_LIMIT),
    frames: notRun.some((one) => one.reason === "frames_not_checked"),
  }
}

/** A finding with what the walk found of its selector: the elements it names (`named`), the stops among them, and its own. */
export function resolved(finding, match = NO_MATCH) {
  const { named, stops } = match
  return { ...finding, named, stops, belongs: stops.length === 1 ? stops[0] : null }
}

/**
 * The outcome of every stop of a load, the first that applies: not run, apart for a frame, the controls of a media
 * element, a text field, being past the check's limit, being one of several stops a finding's selector names, an unstable or faint verdict; else
 * `found` or `missed` for a stop that shows nothing, and `reported` or `clean` for one that shows focus.
 */
export function outcomesOf(stops, check, findings) {
  const belonging = new Set(findings.filter((one) => one.stops.length === 1).map((one) => one.stops[0]))
  const ambiguous = new Set(findings.filter((one) => one.stops.length > 1).flatMap((one) => one.stops))
  return stops.map((stop) => {
    if (!check.ran) return OUTCOME.notRun
    if (stop.kind === "frame") return OUTCOME.frame
    if (stop.kind === "media") return OUTCOME.media
    if (stop.kind === "text") return OUTCOME.text
    if (check.stop_limit && stop.index >= CHECK_STOP_LIMIT) return OUTCOME.pastLimit
    if (ambiguous.has(stop.index)) return OUTCOME.ambiguous
    if (stop.oracle === VERDICT.unstable) return OUTCOME.unstable
    if (stop.oracle === VERDICT.faint) return OUTCOME.faint
    const reported = belonging.has(stop.index)
    if (stop.oracle === VERDICT.nothing) return reported ? OUTCOME.found : OUTCOME.missed
    return reported ? OUTCOME.reported : OUTCOME.clean
  })
}

/** Whether the label of a written case's stop and the pixels disagree: it says focus shows and nothing does, or the reverse. */
export function labelDisagrees(stop) {
  return (
    (stop.label === true && stop.oracle === VERDICT.nothing) || (stop.label === false && stop.oracle === VERDICT.shows)
  )
}

/**
 * The record of one load. `page` is `{ kind, page, expects? }`; `check` is the check's side; `walked` is the walk's
 * answer, `{ ran: false, why }` or `{ ran: true, stops, ended, still, matches }` with a match `{ named, stops }` for
 * each finding in the order of `check.findings`; `labels` are the `{ id, shows }` a written case gives its stops.
 */
export function loadRecord({ page, viewport, check, walked, labels }) {
  const findings = check.findings.map((one, at) => (walked.ran ? resolved(one, walked.matches[at]) : one))
  const stops = walked.ran ? walked.stops : []
  const shows = (stop) => labels?.find((one) => one.id === stop.id)?.shows ?? null
  const labelled = stops.map((stop) => ({ ...stop, label: shows(stop) }))
  const outcomes = walked.ran ? outcomesOf(stops, check, findings) : []
  const reached = new Set(stops.map((stop) => stop.id))
  return {
    kind: page.kind,
    page: page.page,
    viewport,
    ...(page.expects !== undefined && { expects: page.expects }),
    walk: walked.ran
      ? { ran: true, stops: stops.length, ended: walked.ended, still: walked.still }
      : { ran: false, why: walked.why },
    check: {
      ran: check.ran,
      ...(check.why !== undefined && { why: check.why }),
      findings: check.findings.length,
      stop_limit: check.stop_limit,
      frames: check.frames,
    },
    stops: labelled.map((stop, at) => ({ ...stop, outcome: outcomes[at] })),
    findings,
    unreached: (labels ?? []).map((one) => one.id).filter((id) => !reached.has(id)),
  }
}

/**
 * Counts the findings of the loads whose walk ran by what their selectors name, and lists those that belong to no
 * stop, each with the load and why: `ORPHAN.none` or `ORPHAN.several`.
 */
export function findingsSummary(loads) {
  const summary = { total: 0, none: 0, one: 0, several: 0, unreadable: 0, orphans: [] }
  for (const load of loads.filter((one) => one.walk.ran)) {
    for (const finding of load.findings) {
      summary.total += 1
      if (finding.named === null) summary.unreadable += 1
      else if (finding.named === 0) summary.none += 1
      else if (finding.named === 1) summary.one += 1
      else summary.several += 1
      if (finding.belongs === null) {
        const why = finding.stops.length === 0 ? ORPHAN.none : ORPHAN.several
        summary.orphans.push({ load, finding, why })
      }
    }
  }
  return summary
}
