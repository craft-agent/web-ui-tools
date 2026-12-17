import { callCheck } from "./measure-check.mjs"
import { VIEWPORTS } from "./measure-load.mjs"
import { firstLine } from "./measure-shared.mjs"
import { serving } from "./measure-skill-follow-plants.mjs"

/** The viewports every directory is checked at: those of every page. */
export const CHECK_VIEWPORTS = VIEWPORTS
/** The color schemes every directory is checked at. */
export const CHECK_SCHEMES = ["light", "dark"]

/**
 * The kinds of finding the page check has, named as its reply names its checks: a copy of the tool's own list, which
 * a plain script cannot import.
 */
const KINDS = ["overflow", "accessibility", "focus", "errors", "requests", "images"]
/** The name the one page of a call is given: the check takes names of lowercase letters, digits, `_` and `-`. */
const PAGE_NAME = "page"
/** The reason of an entry of `not_run` that concerns the documents inside a frame, not the load it sits in. */
const FRAMES_REASON = "frames_not_checked"
/** The text of a call that gave no error. */
const NO_REPLY = Object.freeze({ code: "no_reply", message: "no result" })

/** The count of every kind of finding at 0. */
const noFindings = () => Object.fromEntries(KINDS.map((kind) => [kind, 0]))

/**
 * The entry of `not_run` that voids the counts: one that concerns a whole load or a whole check, not one rule of a
 * check that could not decide, and not the documents inside a frame.
 */
const voiding = (entry) => entry.rule === undefined && entry.reason !== FRAMES_REASON

/** The reason of an entry of `not_run`, with where it was, as `reason at viewport, scheme`. */
function reasonOf(entry) {
  const where = [entry.viewport, entry.color_scheme].filter((part) => part !== undefined).join(", ")
  return entry.reason + (where === "" ? "" : ` at ${where}`)
}

/**
 * The counts of one reply of the page check, by kind: pure, exported for the test. `reply` is what `callCheck` gives.
 * The result is `{ loads, findings }`, with `loads` the number of loads the reply holds and `findings` the number of
 * findings of every kind over all of them, counted before any was cut; or `{ notRun: reason }` when the call gave no
 * result, or a load or a check did not run: a page that did not load is not a page with no finding.
 */
export function findingsOf(reply) {
  if (reply.result === undefined) {
    const { code, message } = reply.error ?? NO_REPLY
    return { notRun: `${code}: ${firstLine(message ?? "")}` }
  }
  const { viewports = [], color_schemes: schemes = [], not_run: notRun = [], counts = {} } = reply.result
  const unrun = notRun.find(voiding)
  if (unrun) return { notRun: reasonOf(unrun) }
  const findings = noFindings()
  for (const kind of KINDS) {
    const { fail = 0, warn = 0 } = counts[kind] ?? {}
    findings[kind] = fail + warn
  }
  return { loads: viewports.length * schemes.length, findings }
}

/**
 * What the page check finds on `page` of `directory`: `{ loads, findings }`, or `{ notRun: reason }`. `findings` maps
 * each kind of finding the check has to how many it reported over all `loads` (one load per viewport and scheme). A
 * kind with none is there with 0. The directory is served for the call only, and nothing in it is written or removed;
 * `callPage(pages, { viewports, schemes })` gives what `callCheck` gives, by default through the built command line.
 */
export async function checkOf(
  directory,
  page,
  { cli, stateDir, callPage = (pages, options) => callCheck(cli, stateDir, pages, options) },
) {
  const reply = await serving(directory, (origin) =>
    callPage([{ name: PAGE_NAME, url: `${origin}${page}` }], { viewports: CHECK_VIEWPORTS, schemes: CHECK_SCHEMES }),
  )
  return findingsOf(reply)
}
