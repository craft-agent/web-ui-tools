import { share, table } from "./measure-shared.mjs"
import { END_CAP, END_DONE } from "./measure-skill-eval.mjs"

/** How many decimals the cost has. */
export const COST_DIGITS = 2

/** What a cell or a line says when there is nothing to count. */
const NONE_CELL = "none"
/** What a section says when it has nothing to list. */
const NOTHING_TO_LIST = "None."
/** What the Claude Code line says when the version is not known. */
const CLAUDE_UNKNOWN = "not read"
/** What the model line says when no session names a model. */
const NO_MODEL = "not read from any trace"

/** The heads of the table of the ends of the sessions. */
const END_HEADERS = ["Ended", "Sessions"]
/** The headings of the sections every report of a skill measurement ends with. */
const HEADING = { ended: "## How the sessions ended", notRun: "## Not run" }
/** The rows of the table of ends: the label of each way a session ended, and the key in the counts. */
const END_ROWS = [
  ["At the cap of turns", END_CAP],
  ["By finishing", END_DONE],
]

/** A count out of a whole, or `none` when the whole is 0. */
export const ratio = (part, whole) => (whole === 0 ? NONE_CELL : `${part} of ${whole}`)

/** A share, or `none` when the whole is 0. */
export const shareOrNone = (part, whole) => (whole === 0 ? NONE_CELL : share(part, whole))

/** A cost in dollars, with `COST_DIGITS` decimals. */
export const dollars = (cost) => `$${cost.toFixed(COST_DIGITS)}`

/**
 * A section: its heading, its note if any, and its body, or `None.` when the body is empty. The three parts are
 * separated by a blank line, and there is no final line break.
 */
export function section(heading, note, body) {
  return [heading, ...(note === undefined ? [] : ["", note]), "", body.length === 0 ? NOTHING_TO_LIST : body].join("\n")
}

/** The entries of an object by count, most first, the ties in their order. */
export const byCount = (counts) => Object.entries(counts).sort((one, other) => other[1] - one[1])

/** The models as the line of the header gives them: each with its sessions, most first. */
function modelsText(models) {
  const entries = byCount(models)
  if (entries.length === 0) return NO_MODEL
  return entries.map(([name, count]) => `${name} (${count} sessions)`).join(", ")
}

/**
 * The three lines every header opens with, after its title: the version of Claude Code (`data.claude`, or `not read`),
 * the package (`data.plugin`, as `{ name, version }`, and `data.skills`) and the models, which are the `models` of the
 * counts of the sessions, as `{ name: sessions }`.
 */
export function packageLines(data, models) {
  const { plugin } = data
  return [
    `- Claude Code: ${data.claude ?? CLAUDE_UNKNOWN}`,
    `- The package: ${plugin.name} ${plugin.version}, with ${data.skills.length} skills: ${data.skills.join(", ")}`,
    `- Model: ${modelsText(models)}`,
  ]
}

/** The section of the ways the sessions ended, as a table; `ended` is the counts of the sessions, by way of ending. */
export function endedSection(ended) {
  return [
    HEADING.ended,
    "",
    table(
      END_HEADERS,
      END_ROWS.map(([label, key]) => [label, ended[key]]),
    ),
  ].join("\n")
}

/** The section of the sessions that did not run, from one line for each, or `None.` when there are none. */
export function notRunSection(lines) {
  return section(HEADING.notRun, undefined, lines.join("\n"))
}
