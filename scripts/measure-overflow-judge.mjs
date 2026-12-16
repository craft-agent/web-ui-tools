import { whyOf } from "./measure-act-cases.mjs"
import { TOUCH, WINDOW } from "./measure-load.mjs"
import { CLASS } from "./measure-overflow-oracle.mjs"

/** The two rules of the check that are measured. */
export const RULE = { overflow: "horizontal_overflow", layout: "layout_wider_than_viewport" }
/** What a load comes to: counted, or apart for a stated reason, or not run. */
export const OUTCOME = {
  notRun: "not_run",
  notPlaced: "apart: not_placed",
  cut: "apart: cut",
  found: "found",
  missed: "missed",
  reported: "reported",
  clean: "clean",
}
/** What a finding's selector names of the element that causes the overflow, from the best to the least. */
export const RELATION = {
  itself: "itself",
  around: "around",
  inside: "inside",
  page: "page",
  other: "else",
  nothing: "nothing",
}
/** The relations in the order a load's answer takes the best of its findings. */
export const RELATIONS = Object.values(RELATION)
/** The word a written case's label uses for a page that is shown zoomed out. */
export const SHRUNK = "shrunk"
/** The check whose findings are read. */
const OVERFLOW = "overflow"
/** The reasons of `not_run` entries that do not stop the check from running. */
const KEEPS_RUNNING = new Set(["undecided", "frames_not_checked", "stop_limit"])
/** What a selector says when a finding has none. */
const NO_SELECTOR = null
/** What the oracle has of a finding's selector when it was not resolved: it names nothing known. */
const UNRESOLVED = { named: null, itself: false, up: null, inside: false, page: false }

/**
 * The check's side of one load, from what `checkPages` gave for the page `name` and the `viewport`: `ran` and, when it
 * did not, `why`; the `findings` of the overflow check, each `{ rule, selector, excerpt }`. A call that failed or a
 * result still cut did not run, and neither did a load a `not_run` entry stopped, whatever its check, unless the
 * check is another one.
 */
export function checkSideOf(entry, name, viewport) {
  if (entry?.failed !== undefined) return { ran: false, why: entry.failed, findings: [] }
  if (entry?.result === undefined) return { ran: false, why: "no answer", findings: [] }
  if (entry.cut) return { ran: false, why: "the result was cut", findings: [] }
  const mine = (one) => one.page === name && one.viewport === viewport
  const stopped = (entry.result.not_run ?? [])
    .filter(mine)
    .find((one) => !KEEPS_RUNNING.has(one.reason) && (one.check === undefined || one.check === OVERFLOW))
  const findings = (entry.result.findings ?? [])
    .filter((one) => mine(one) && one.check === OVERFLOW)
    .map((one) => ({ rule: one.rule, selector: one.selector ?? NO_SELECTOR, excerpt: one.excerpt ?? "" }))
  return { ran: stopped === undefined, ...(stopped && { why: whyOf(stopped) }), findings }
}

/** Whether a side reported the rule: at least one of its findings has it. */
export const reportedBy = (check, rule) => check.findings.some((one) => one.rule === rule)

/** What a page does, which is what the oracle saw of it, from the page that fits to the one that is cut off. */
export const DOES = {
  fits: "fits",
  scrolls: "scrolls",
  shrunk: "shown shrunk",
  shrunkAndScrolls: "shown shrunk and scrolls",
  cut: "cut off",
}

/**
 * What a page does, from the oracle's answer: it scrolls, is shown shrunk (the browser zoomed it out), both, is cut
 * off (no input moves it and a script does, and it is not shown shrunk), or fits.
 */
export function doesOf(oracle) {
  const scrolls = oracle.class === CLASS.scrolls
  if (scrolls) return oracle.shrunk ? DOES.shrunkAndScrolls : DOES.scrolls
  if (oracle.shrunk) return DOES.shrunk
  return oracle.class === CLASS.cut ? DOES.cut : DOES.fits
}

/**
 * Whether the check reported the fault of a load at the viewport: a finding of the rule on horizontal overflow, in a
 * window; of either rule, at the touch viewport.
 */
export const reportedOn = (viewport, check) =>
  reportedBy(check, RULE.overflow) || (viewport === TOUCH && reportedBy(check, RULE.layout))

/**
 * The outcome of a load: not run when either side did not run; apart when an added cause found no place, or when the
 * page is cut off and not shown shrunk (content out of reach). The fault a person meets is a page that scrolls
 * sideways or, at the touch viewport, is shown shrunk, since without `initial-scale=1` the browser zooms a page out
 * until its content fits. The check reported it when it has a finding of the rule on horizontal overflow, in a
 * window; of either rule, at the touch viewport. Then `found` or `missed` for a fault, `reported` or `clean` for a page
 * that has none.
 */
export function outcomeOf({ viewport, oracle, check, added }) {
  if (!oracle.ran || !check.ran) return OUTCOME.notRun
  if (added && !oracle.placed) return OUTCOME.notPlaced
  const reported = reportedOn(viewport, check)
  if (oracle.class === CLASS.scrolls || oracle.shrunk) return reported ? OUTCOME.found : OUTCOME.missed
  if (oracle.class === CLASS.cut) return OUTCOME.cut
  return reported ? OUTCOME.reported : OUTCOME.clean
}

/**
 * What a selector names of the cause, from what the page said of it (`named`, `itself`, `up`, `inside`, `page`; see
 * `resolveIn`): the first of `itself`, `around`, `inside`, `page`, `else` that applies; `nothing` when it names no
 * element, or is no valid selector.
 */
export function relationOf(match) {
  if (match.named === null || match.named === 0) return RELATION.nothing
  if (match.itself) return RELATION.itself
  if (match.up !== null) return RELATION.around
  if (match.inside) return RELATION.inside
  if (match.page) return RELATION.page
  return RELATION.other
}

/**
 * A finding of the overflow rule with what its selector names: how many elements (`named`), and, when the cause is
 * `known`, the `relation` and, for `around`, how many levels `up` the nearest is. Another rule's finding names nothing.
 */
export function resolved(finding, match, known) {
  if (finding.rule !== RULE.overflow) return { ...finding, named: null, relation: null, up: null }
  const facts = match ?? UNRESOLVED
  const relation = known ? relationOf(facts) : null
  return { ...finding, named: facts.named, relation, up: relation === RELATION.around ? facts.up : null }
}

/**
 * A load's own answer for what its selectors name: the best relation of its findings, how many findings it has and
 * how many of them are `else`; null when the cause is unknown or there is no finding of the rule.
 */
export function selectorAnswer(findings) {
  const own = findings.filter((one) => one.relation !== null)
  if (own.length === 0) return null
  const best = Math.min(...own.map((one) => RELATIONS.indexOf(one.relation)))
  return {
    best: RELATIONS[best],
    findings: own.length,
    other: own.filter((one) => one.relation === RELATION.other).length,
  }
}

/** The word the oracle says of a page in the words of the labels: `shrunk` when it is shown shrunk, else its class. */
export const wordOf = (oracle) => (oracle.shrunk ? SHRUNK : oracle.class)

/** The name of the label a written case gives a load: `desktop` in the window, `phone` at the touch viewport. */
export const labelNameOf = (viewport) => (viewport === WINDOW ? "desktop" : "phone")

/**
 * The record of one load. `load` is `{ kind, page, viewport, added?, labels? }` (`labels`: `{ desktop, phone, cause,
 * why }` of a written case); `check` the check's side; `oracle` the oracle's answer, `{ ran: false, why }` or `{ ran:
 * true, ... }` as `measureLoad` gives it, whose `matches` hold one for each finding of the overflow rule, in the
 * order of the check's findings; `already` how many findings the same page had with nothing added. The record keeps
 * one `outcome`, and which rules the check reported.
 */
export function loadRecord({ load, check, oracle, already }) {
  const { kind, page, viewport, added, labels } = load
  const { matches = [], ...answer } = oracle
  const rest = [...matches]
  const findings = check.findings.map((one) =>
    resolved(one, one.rule === RULE.overflow ? rest.shift() : null, answer.known === true),
  )
  const outcome = outcomeOf({ viewport, oracle, check, added: added !== undefined })
  const word = oracle.ran ? wordOf(oracle) : null
  const says = labels === undefined ? null : labels[labelNameOf(viewport)]
  return {
    kind,
    page,
    viewport,
    ...(added !== undefined && { added, already }),
    oracle: answer,
    check: {
      ran: check.ran,
      ...(check.why !== undefined && { why: check.why }),
      overflow: reportedBy(check, RULE.overflow),
      layout: reportedBy(check, RULE.layout),
      findings,
    },
    ...(labels !== undefined && {
      label: {
        viewport: labelNameOf(viewport),
        says,
        oracle: word,
        agrees: word === null ? null : says === word,
        cause: labels.cause,
        why: labels.why,
      },
    }),
    selector: outcome === OUTCOME.found ? selectorAnswer(findings) : null,
    outcome,
  }
}
