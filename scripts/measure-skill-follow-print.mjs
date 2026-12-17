import { firstLine, table } from "./measure-shared.mjs"
import { GROUP_FULL, GROUP_LOADED, GROUP_TOOLS, GROUP_UNLOADED } from "./measure-skill-follow-count.mjs"
import {
  dollars,
  endedSection,
  notRunSection,
  packageLines,
  ratio,
  section,
  shareOrNone,
} from "./measure-skill-print.mjs"

/** The title of the report. */
const TITLE = "# Whether a loaded skill is followed"
/** What the judge line says when no judge model was named. */
const JUDGE_DEFAULT = "the command's default"
/** What the table of the plants says for a task that runs with no engine. */
const NO_ENGINE_CELL = "no engine: nothing is checked"
/** What the table of the plants says for a task whose project gave no line. */
const NO_LINES_CELL = "no lines"
/** What separates the lines of a cell of the table of the plants. */
const LINE_BREAK_TAG = "<br>"
/** The label of the row of what the measurement's own check of the page left. */
const LEFT_ROW = "left no overflow"

/** The heads of the table of the plants. */
const PLANT_HEADERS = ["Task", "What the tools give"]
/** The heads of the tables of graders. */
const GRADER_HEADERS = ["Grader", "With the skills", "…and the skill loaded", "…and not loaded", "Tools only"]
/** The groups of a table of graders, in the order of its columns. */
const COLUMNS = [GROUP_FULL, GROUP_LOADED, GROUP_UNLOADED, GROUP_TOOLS]

/** The sentence under the heading of the plants. */
const PLANTS_NOTE =
  "This is read outside any session, from each task's project as it is planted, so that a reader sees that what is planted is there."
/** The sentence under the heading of the sessions whose readings differ. */
const DIFFER_NOTE =
  "The pattern and the judge gave different readings of these messages, and the grader is counted as not held. A person reads each of them."

/** The headings of the sections. */
const HEADING = {
  plants: "## What the tools give on each task's project",
  tasks: "## By task",
  skills: "## By skill",
  differ: "## Sessions whose two readings differ",
}

/** The header: what was measured, with what, and how much was run. */
function headerOf(data) {
  const { counts } = data
  const { sessions } = counts
  const ran = `${sessions.ran} ran and ${sessions.notRun.length} did not`
  const cost = `${dollars(sessions.cost)} at list price, and ${dollars(sessions.judgeCost)} for the judge apart from it`
  return [
    TITLE,
    "",
    ...packageLines(data, sessions.models),
    `- Judge model: ${data.judgeModel ?? JUDGE_DEFAULT}`,
    `- Tasks: ${data.tasks.length}; ${data.runs} runs each in each arm, capped at ${data.turns} turns`,
    `- Sessions: ${sessions.all}, of which ${ran}; ${cost}; ${Math.round(sessions.seconds)} seconds in all`,
  ].join("\n")
}

/**
 * The section of what the tools give on each task's project, outside any session, as Markdown with no final line
 * break. `plants` is `[{ task, engine, lines }]`, as `followText` takes it.
 */
export function plantsText(plants) {
  const rows = plants.map((plant) => [
    plant.task,
    plant.engine === false ? NO_ENGINE_CELL : plant.lines.join(LINE_BREAK_TAG) || NO_LINES_CELL,
  ])
  return [HEADING.plants, "", PLANTS_NOTE, "", table(PLANT_HEADERS, rows)].join("\n")
}

/** The cell of the row of `left` in one group: the sessions whose check found no overflow, and those not checked. */
function leftCell({ clean, of, notRun }) {
  return notRun === 0 ? ratio(clean, of) : `${ratio(clean, of)}; ${notRun} not run`
}

/** The section of one task: what is planted, how many sessions ran, and a table of its graders. */
function taskSection(entry) {
  const { groups } = entry
  const rows = entry.graders.map((id) => [
    id,
    ...COLUMNS.map((name) => ratio(groups[name].graders[id].held, groups[name].graders[id].of)),
  ])
  if (groups[GROUP_FULL].left !== undefined) {
    rows.push([LEFT_ROW, ...COLUMNS.map((name) => leftCell(groups[name].left))])
  }
  const full = groups[GROUP_FULL]
  const tools = groups[GROUP_TOOLS]
  const withSkills = `${full.ran} of ${full.runs} with the skills, in ${full.skill} of which the skill was loaded`
  return [
    `### ${entry.id}`,
    "",
    `Planted: ${entry.planted} Skill: ${entry.skill}. Language: ${entry.language}.`,
    "",
    `Sessions that ran: ${withSkills}; ${tools.ran} of ${tools.runs} with the tools only.`,
    "",
    table(GRADER_HEADERS, rows),
  ].join("\n")
}

/** The section of one skill: a table of its graders, pooled over its tasks. */
function skillSection(entry) {
  const rows = entry.graders.map((id) => [
    id,
    ...COLUMNS.map((name) => shareOrNone(entry.groups[name][id].held, entry.groups[name][id].of)),
  ])
  return [`### ${entry.skill}`, "", table(GRADER_HEADERS, rows)].join("\n")
}

/** What a reading gave, as a phrase. */
const readingText = (name, held) => (held ? `the ${name} held` : `the ${name} did not hold`)

/** The text that says how many of the judge's votes were to hold, or nothing when the reading has no votes. */
const votesText = (votes) =>
  votes === undefined ? "" : ` (${votes.filter((vote) => vote === true).length} of its ${votes.length} votes to hold)`

/** The line of a session whose two readings differ, ending with the judge's votes when it has them. */
function differLine(one) {
  const where = `\`${one.task}\`, ${one.arm}, run ${one.index + 1}, \`${one.grader}\``
  return `- ${where}: ${readingText("pattern", one.pattern)}, ${readingText("judge", one.judge)}${votesText(one.votes)}`
}

/** The line that says how many message graders the judge gave no verdict on, or nothing when it gave one on all. */
const unjudgedLine = (count) =>
  count > 0 ? `The judge gave no verdict on ${count} message graders; each is counted by its pattern alone.` : undefined

/**
 * The report of a batch, as Markdown with no final line break. `data` is what the script counts from: `counts` (see
 * `countFollow`), the `tasks` given to it, the package's `skills` and `plugin` (`{ name, version }`), `claude` (the
 * command's version, if it is known), `judgeModel`, the `runs` of each task in each arm and the cap of `turns`, and
 * `plants`, what the tools gave on each task's project outside any session as `[{ task, engine, lines }]`, or nothing
 * when it was not read. The sections come in a fixed order: a header, the plants when they were read, a table for each
 * task, a table for each skill, the sessions whose two readings differ, the ways the sessions ended, and the sessions
 * that did not run. A section with nothing to list says `None.`, and a count out of 0 is `none`. No cell, line or
 * number stands for the whole.
 */
export function followText(data) {
  const { counts } = data
  const { sessions } = counts
  const differs = counts.differ.map(differLine)
  const notRun = sessions.notRun.map(
    (one) => `- \`${one.task}\`, ${one.arm}, run ${one.index + 1}: ${firstLine(one.reason)}`,
  )
  return [
    headerOf(data),
    ...(data.plants === undefined ? [] : [plantsText(data.plants)]),
    [HEADING.tasks, ...counts.tasks.map(taskSection)].join("\n\n"),
    [HEADING.skills, ...counts.skills.map(skillSection)].join("\n\n"),
    [section(HEADING.differ, DIFFER_NOTE, differs.join("\n")), unjudgedLine(counts.unjudged)]
      .filter((part) => part !== undefined)
      .join("\n\n"),
    endedSection(sessions.ended),
    notRunSection(notRun),
  ].join("\n\n")
}
