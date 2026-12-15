import { section } from "./measure-act-print.mjs"
import { OUTCOME, RELATION } from "./measure-overflow-judge.mjs"
import { CLASS, INPUT, TAG } from "./measure-overflow-oracle.mjs"

/**
 * Whether a line of a list gives how many pixels an input moved the page. They are not given: how far a gesture moves
 * a page differs by a few pixels between two runs of the same page, and a number that differs says nothing. They are
 * in the file `--out` writes.
 */
export const SHOW_MOVES = false
/** How many digits of the scale a line gives. */
const SCALE_DIGITS = 2
/** How many characters of a viewport tag's content a line gives. */
const TAG_MAX = 80
/** The names of the inputs in a line. */
const INPUT_NAMES = { [INPUT.keys]: "the arrow keys", [INPUT.wheel]: "the wheel", [INPUT.swipe]: "a swipe" }
/** The height a gesture was made at, by its index. */
const HEIGHT_NAMES = ["a sixth", "half", "five sixths"]

/** The start of every line of a list: which load it is, and what was added to it. */
export function whereOf(load) {
  const added = load.added === undefined ? "" : ` with \`${load.added.cause}\` at ${load.added.at}`
  return `${load.kind} ${load.page} ${load.viewport}${added}`
}

/** How the input that moved the page, the last one tried, reads on a line. */
function moverText(tried) {
  const last = tried.at(-1)
  const at = last.at === null ? "" : ` at ${HEIGHT_NAMES[last.at]} of the height`
  const by = SHOW_MOVES ? ` by ${last.moved} px` : ""
  return `${INPUT_NAMES[last.input]}${at} towards the ${last.direction}${by}`
}

/** How the script's reach reads on a line: how far it moved the page each way. */
const reachText = ([left, right]) => `${-left} px to the left and ${right} px to the right`

/** How the page's viewport tag reads on a line: none, or its content cut; nothing when the oracle did not read it. */
function tagText(tag) {
  if (tag === undefined) return ""
  if (tag.kind === TAG.none) return ", no viewport tag"
  return `, viewport tag \`${tag.content.slice(0, TAG_MAX)}\``
}

/**
 * What the oracle saw of a load, on a line: its class, what moved it, the scale when it is shown shrunk and its
 * viewport tag.
 */
export function oracleText(oracle) {
  if (!oracle.ran) return `the oracle did not run (${oracle.why})`
  const shrunk = oracle.shrunk ? `, shown shrunk at scale ${oracle.start.scale.toFixed(SCALE_DIGITS)}` : ""
  const tag = tagText(oracle.tag)
  if (oracle.class === CLASS.scrolls) return `the oracle: scrolls, moved by ${moverText(oracle.tried)}${shrunk}${tag}`
  const none = `no input moved it (${oracle.tried.length} tried)`
  if (oracle.class === CLASS.cut)
    return `the oracle: cut off, ${none}, a script moved it ${reachText(oracle.reach)}${shrunk}${tag}`
  return `the oracle: fits, ${none} and a script could not${shrunk}${tag}`
}

/** What the check reported of a load, on a line: its rules, each overflow finding with its selector. */
export function checkText(check) {
  if (!check.ran) return `the check did not run (${check.why})`
  const rules = check.findings.map((one) => (one.selector === null ? one.rule : `${one.rule} \`${one.selector}\``))
  return rules.length > 0 ? `the check: ${rules.join(", ")}` : "the check: nothing"
}

/** One line of a list about a load: where it is, what the oracle saw and what the check reported. */
const lineOf = (load) => `- ${whereOf(load)}: ${oracleText(load.oracle)}; ${checkText(load.check)}`

/** The lines of a list of the loads that have the outcome. */
const loadsWith = (loads, outcome) => loads.filter((one) => one.outcome === outcome).map(lineOf)

/** The lines about the findings of the found loads whose selector names something else or nothing. */
function selectorLines(loads) {
  return loads
    .filter((one) => one.outcome === OUTCOME.found)
    .flatMap((one) =>
      one.check.findings
        .filter((finding) => finding.relation === RELATION.other || finding.relation === RELATION.nothing)
        .map((finding) => {
          if (finding.selector === null) return `- ${whereOf(one)}: a finding with no selector`
          const names = finding.named === null ? "is no valid selector" : `names ${finding.named} elements`
          return `- ${whereOf(one)}: \`${finding.selector}\` ${names} (${finding.relation})`
        }),
    )
}

/** The lines about the loads of written cases whose label and the oracle differ. */
function labelLines(loads) {
  return loads
    .filter((one) => one.label?.agrees === false)
    .map(
      (one) =>
        `- ${whereOf(one)}: the label says ${one.label.says}, the oracle ${one.label.oracle}; ${checkText(one.check)}; ${one.label.why}`,
    )
}

/** The lines of the loads, either side of which did not run. */
function notRunLines(loads) {
  const why = (side) => (side.ran ? "ran" : side.why)
  return loads
    .filter((one) => !one.oracle.ran || !one.check.ran)
    .map((one) => `- ${whereOf(one)}: the check: ${why(one.check)}; the oracle: ${why(one.oracle)}`)
}

/** The lists of the report, each with its count in the heading. */
export function listSections(loads) {
  return [
    section("Missed", loadsWith(loads, OUTCOME.missed)),
    section("Reported with no fault", loadsWith(loads, OUTCOME.reported)),
    section("Cut off", loadsWith(loads, OUTCOME.cut)),
    section("Selectors that name something else or nothing", selectorLines(loads)),
    section("Where a label and the oracle differ", labelLines(loads)),
    section("Added causes with no place", loadsWith(loads, OUTCOME.notPlaced)),
    section("Not run", notRunLines(loads)),
  ]
}
