import { tally } from "./measure-shared.mjs"

/** The checks of `webui_page_read`: a copy of `PAGE_CHECKS` in `src/core/page/schemas.ts`, which a plain script cannot import. */
const PAGE_CHECKS = ["overflow", "accessibility", "focus", "errors", "requests", "images"]
/** The check an entry of `not_run` that names none belongs to: the load of the page itself. */
export const LOAD = "load"
/** The checks an answer holds lines for, in the order of a report. */
export const ANSWER_CHECKS = [...PAGE_CHECKS, LOAD]
/** How a comparison of the passes of one check ends. */
export const OUTCOME = { same: "same", differs: "differs", notRun: "not_run" }
/** The fewest passes that must have run for two to be compared. */
export const LEAST_RAN = 2
/** What a line of a finding begins with. */
const FINDING = "finding"
/** What a line of an entry of `not_run` begins with. */
const NOT_RUN = "not_run"
/** What an answer says of a pass that gave none. */
const NO_ANSWER = "no answer"
/** What an answer says of a pass whose result was cut. */
const CUT = "the result was cut"

/** The line of a finding: its rule, severity, selector, excerpt and count, as JSON. */
const findingLine = ({ rule, severity, selector, excerpt, count }) =>
  `${FINDING} ${JSON.stringify({ rule, severity, selector, excerpt, count })}`

/** The line of an entry of `not_run`: everything of it but the load and the check it names, as JSON with its keys sorted. */
function notRunLine(entry) {
  const { page, viewport, color_scheme: scheme, check, ...rest } = entry
  return `${NOT_RUN} ${JSON.stringify(Object.fromEntries(Object.entries(rest).sort()))}`
}

/** Whether an entry of `not_run` concerns the load: each of its page, viewport and color scheme that it names is the load's. */
const concerns = (entry, load) =>
  (entry.page === undefined || entry.page === load.page) &&
  (entry.viewport === undefined || entry.viewport === load.viewport) &&
  (entry.color_scheme === undefined || entry.color_scheme === load.scheme)

/**
 * What one pass of the check answered for a load, `{ page, viewport, scheme }`, from the entry `checkPages` gave for the
 * page: `{ ran: true, lines }`, where `lines` holds the sorted lines of the findings and of the entries of `not_run`
 * of each check, or `{ ran: false, why }` when the call failed, its result was cut or there was no entry.
 */
export function answerOf(entry, load) {
  if (entry === undefined) return { ran: false, why: NO_ANSWER }
  if (entry.failed !== undefined) return { ran: false, why: entry.failed }
  if (entry.cut) return { ran: false, why: CUT }
  const lines = Object.fromEntries(ANSWER_CHECKS.map((check) => [check, []]))
  for (const finding of entry.result.findings ?? []) {
    if (finding.page === load.page && finding.viewport === load.viewport && finding.color_scheme === load.scheme)
      lines[finding.check].push(findingLine(finding))
  }
  for (const one of entry.result.not_run ?? []) {
    if (concerns(one, load)) lines[one.check ?? LOAD].push(notRunLine(one))
  }
  for (const list of Object.values(lines)) list.sort()
  return { ran: true, lines }
}

/** The lines made distinct: the second of two equal lines ends in ` (#2)`, the third in ` (#3)`, and so on. */
function distinct(lines) {
  const seen = new Map()
  return [...lines].sort().map((line) => {
    const times = (seen.get(line) ?? 0) + 1
    seen.set(line, times)
    return times === 1 ? line : `${line} (#${times})`
  })
}

/** The comparison of one check over the answers of the passes that ran: its outcome and each line not every pass holds. */
function compareCheck(ran, check) {
  if (ran.length < LEAST_RAN) return { outcome: OUTCOME.notRun, differing: [] }
  const held = tally(
    ran.flatMap((answer) => distinct(answer.lines[check])),
    (line) => line,
  )
  const differing = [...held]
    .filter(([, passes]) => passes < ran.length)
    .map(([line, passes]) => ({ line, held: passes }))
    .sort((one, other) => (one.line < other.line ? -1 : one.line > other.line ? 1 : one.held - other.held))
  return { outcome: differing.length > 0 ? OUTCOME.differs : OUTCOME.same, differing }
}

/**
 * The comparison of a load's answers, one for each pass, check by check: `{ passes, ran, checks }`, where `checks`
 * gives each check's `outcome` (`same` when every pass that ran gave the same lines, `differs` when two differ,
 * `not_run` when fewer than two passes ran) and its `differing` lines, each with how many of the `ran` passes hold it.
 */
export function compareAnswers(answers) {
  const ran = answers.filter((answer) => answer.ran)
  return {
    passes: answers.length,
    ran: ran.length,
    checks: Object.fromEntries(ANSWER_CHECKS.map((check) => [check, compareCheck(ran, check)])),
  }
}

/** The checks of a comparison that differ. */
export const differingChecks = (comparison) =>
  ANSWER_CHECKS.filter((check) => comparison.checks[check].outcome === OUTCOME.differs)
