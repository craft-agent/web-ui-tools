import { firstLine, share, table } from "./measure-shared.mjs"
import { END_CAP, END_DONE } from "./measure-skill-eval.mjs"
import { FOR, NEEDS_NONE, NOTHING, NO_TURN, SOURCES } from "./measure-skill-load-count.mjs"

/** The title of the report. */
const TITLE = "# Whether each skill loads for the requests it is for"
/** What a cell or a line says when there is nothing to count. */
const NONE_CELL = "none"
/** What a section says when it has nothing to list. */
const NOTHING_TO_LIST = "None."
/** What the Claude Code line says when the version is not known. */
const CLAUDE_UNKNOWN = "not read"
/** What the model line says when no session names a model. */
const NO_MODEL = "not read from any trace"
/** The text of a row of the sessions that loaded no skill. */
const NO_TURN_LABEL = "none was loaded"
/** How many decimals the cost has. */
export const COST_DIGITS = 2

/** The heads of the table of requests a skill is for. */
const FOR_HEADERS = ["Skill", "Requests", "Sessions", "The skill was loaded", "In English", "In Japanese"]
/** The heads of the table of requests a skill is for, by source. */
const SOURCE_HEADERS = ["Skill", "A phrase of the skill's description", "A writer who read no skill", "A person"]
/** The heads of the table of near misses. */
const NEAR_HEADERS = [
  ...["Skill", "Requests", "Sessions", "The skill was loaded"],
  ...["Needs another skill: that one was loaded", "Needs none: none of the package was loaded"],
]
/** The heads of the table of the other skills. */
const OTHER_HEADERS = ["Skill", "Sessions"]
/** The heads of the table of the turns of the first load. */
const TURN_HEADERS = ["Turn of the first load", "Sessions"]
/** The heads of the table of the ends of the sessions. */
const END_HEADERS = ["Ended", "Sessions"]

/** The sentence under the heading of the requests a skill is for. */
const FOR_NOTE = "How often the skill was loaded, of the sessions that ran."
/** The line over the table by source. */
const SOURCE_NOTE = "By where a request comes from:"
/** The sentence under the heading of the near misses. */
const NEAR_NOTE =
  "How often the skill was loaded for a request that only resembles what it is for, of the sessions that ran."
/** The sentence under the heading of the requests that went the wrong way. */
const WRONG_NOTE =
  "A request a skill is for, in most of whose runs the skill was not loaded, and a near miss, in most of whose runs it was."
/** The sentence under the heading of the other skills. */
const OTHERS_NOTE = "Skills from outside the package, by how many sessions loaded each."

/** The headings of the sections. */
const HEADING = {
  for: "## Requests a skill is for",
  near: "## Near misses",
  wrong: "## Requests that went the wrong way in most of their runs",
  others: "## What else was loaded",
  turns: "## When a skill was loaded",
  ended: "## How the sessions ended",
  notRun: "## Not run",
}

/** The rows of the table of ends: the label of each way a session ended, and the key in the counts. */
const END_ROWS = [
  ["At the cap of turns", END_CAP],
  ["By finishing", END_DONE],
]

/** A count out of a whole, or `none` when the whole is 0. */
const ratio = (part, whole) => (whole === 0 ? NONE_CELL : `${part} of ${whole}`)

/** A share, or `none` when the whole is 0. */
const shareOrNone = (part, whole) => (whole === 0 ? NONE_CELL : share(part, whole))

/** A section: its heading, its note if any, and its body, or `None.` when the body is empty. */
function section(heading, note, body) {
  return [heading, ...(note === undefined ? [] : ["", note]), "", body.length === 0 ? NOTHING_TO_LIST : body].join("\n")
}

/** The entries of an object by count, most first, the ties in their order. */
const byCount = (counts) => Object.entries(counts).sort((one, other) => other[1] - one[1])

/** The `instead` of a request as a phrase: skills by count, most first, then nothing. */
function insteadText(instead) {
  const entries = byCount(instead)
  const ordered = [...entries.filter(([name]) => name !== NOTHING), ...entries.filter(([name]) => name === NOTHING)]
  return ordered.map(([name, count]) => `${name} in ${count}`).join(", ")
}

/** A request's text as it stands in a line: in double quotes, the line breaks made spaces. */
const quoted = (text) => `"${String(text).replace(/\r\n|\r|\n/g, " ")}"`

/** The line of a request that went the wrong way. */
function wrongLine(entry) {
  const where = `(${entry.language}, ${entry.source})`
  const head = `- \`${entry.id}\``
  const loaded = `loaded in ${entry.loaded} of ${entry.ran}`
  if (entry.kind === FOR) {
    const instead = insteadText(entry.instead ?? {})
    return `${head}, for ${entry.skill} ${where}: ${loaded}${instead === "" ? "" : `; instead ${instead}`}. ${quoted(entry.request)}`
  }
  const needs = entry.needs === NEEDS_NONE ? "needs none" : `needs ${entry.needs}`
  const needed = entry.needs === NEEDS_NONE ? "" : `; ${entry.needs} in ${entry.needed ?? 0}`
  return `${head}, near ${entry.skill}, ${needs} ${where}: ${entry.skill} ${loaded}${needed}. ${quoted(entry.request)}`
}

/** The requests that went the wrong way: those a skill is for first, then the near misses. */
function wrongEntries(requests) {
  const wrong = requests.filter((entry) => entry.wrong === true)
  return [...wrong.filter((entry) => entry.kind === FOR), ...wrong.filter((entry) => entry.kind !== FOR)]
}

/** The models as the line of the header gives them: each with its sessions, most first. */
function modelsText(models) {
  const entries = byCount(models)
  if (entries.length === 0) return NO_MODEL
  return entries.map(([name, count]) => `${name} (${count} sessions)`).join(", ")
}

/** The header: what was measured, with what, and how much was run. */
function headerOf(data) {
  const { counts, plugin } = data
  const sessions = counts.sessions
  const forCount = counts.requests.filter((entry) => entry.kind === FOR).length
  const nearCount = counts.requests.length - forCount
  return [
    TITLE,
    "",
    `- Claude Code: ${data.claude ?? CLAUDE_UNKNOWN}`,
    `- The package: ${plugin.name} ${plugin.version}, with ${data.skills.length} skills: ${data.skills.join(", ")}`,
    `- Model: ${modelsText(sessions.models)}`,
    `- Requests: ${counts.requests.length}, of which a skill is for ${forCount} and ${nearCount} are near misses; ${data.runs} runs each, capped at ${data.turns} turns`,
    `- Sessions: ${sessions.all}, of which ${sessions.ran} ran and ${sessions.notRun.length} did not; $${sessions.cost.toFixed(COST_DIGITS)} at list price; ${Math.round(sessions.seconds)} seconds in all`,
  ].join("\n")
}

/** The table of the requests a skill is for, and the table of them by source. */
function forSection(counts, skills) {
  const entries = skills.map((skill) => counts.skills.find((one) => one.skill === skill).for)
  const rows = skills.map((skill, at) => {
    const one = entries[at]
    const { en, ja } = one.language
    return [
      ...[skill, one.requests, one.ran, shareOrNone(one.loaded, one.ran)],
      ...[ratio(en.loaded, en.ran), ratio(ja.loaded, ja.ran)],
    ]
  })
  const sourceRows = skills.map((skill, at) => [
    skill,
    ...SOURCES.map((source) => ratio(entries[at].source[source].loaded, entries[at].source[source].ran)),
  ])
  return [
    HEADING.for,
    "",
    FOR_NOTE,
    "",
    table(FOR_HEADERS, rows),
    "",
    SOURCE_NOTE,
    "",
    table(SOURCE_HEADERS, sourceRows),
  ].join("\n")
}

/** The table of the near misses. */
function nearSection(counts, skills) {
  const rows = skills.map((skill) => {
    const one = counts.skills.find((entry) => entry.skill === skill).near
    return [
      ...[skill, one.requests, one.ran, shareOrNone(one.loaded, one.ran)],
      ...[ratio(one.another.needed, one.another.ran), ratio(one.none.quiet, one.none.ran)],
    ]
  })
  return [HEADING.near, "", NEAR_NOTE, "", table(NEAR_HEADERS, rows)].join("\n")
}

/** The rows of the turns of the first load: in rising order, then the sessions that loaded none. */
function turnRows(firstTurn) {
  const turns = Object.keys(firstTurn)
    .filter((key) => key !== NO_TURN)
    .sort((one, other) => Number(one) - Number(other))
  const rows = turns.map((turn) => [turn, firstTurn[turn]])
  return NO_TURN in firstTurn ? [...rows, [NO_TURN_LABEL, firstTurn[NO_TURN]]] : rows
}

/**
 * The report of a batch, as Markdown with no final line break. `data` is what the script counts from: `counts` (see
 * `countLoads`), the package's `skills` and `plugin` (`{ name, version }`), `claude` (the command's version, if it is
 * known), and the `runs` of each request and the cap of `turns`. The sections come in a fixed order: a header, the
 * requests a skill is for, the near misses, the requests that went the wrong way, the other skills loaded, the turn of
 * the first load, the ways the sessions ended, and the sessions that did not run. A section with nothing to list says
 * `None.`, and a share with a whole of 0 is `none`.
 */
export function reportText(data) {
  const { counts, skills } = data
  const { sessions } = counts
  const wrong = wrongEntries(counts.requests).map(wrongLine).join("\n")
  const others = byCount(sessions.others)
  const turns = turnRows(sessions.firstTurn)
  const notRun = sessions.notRun.map((one) => `- \`${one.request}\`, run ${one.index + 1}: ${firstLine(one.reason)}`)
  return [
    headerOf(data),
    forSection(counts, skills),
    nearSection(counts, skills),
    section(HEADING.wrong, WRONG_NOTE, wrong),
    section(HEADING.others, OTHERS_NOTE, others.length === 0 ? "" : table(OTHER_HEADERS, others)),
    [HEADING.turns, "", table(TURN_HEADERS, turns)].join("\n"),
    [
      HEADING.ended,
      "",
      table(
        END_HEADERS,
        END_ROWS.map(([label, key]) => [label, sessions.ended[key]]),
      ),
    ].join("\n"),
    section(HEADING.notRun, undefined, notRun.join("\n")),
  ].join("\n\n")
}
