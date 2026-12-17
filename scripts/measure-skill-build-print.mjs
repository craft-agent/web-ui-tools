import { firstLine, table, tally } from "./measure-shared.mjs"
import { chosenOf } from "./measure-skill-build-blind.mjs"
import { ORDERS as READING_ORDERS } from "./measure-skill-build-judge.mjs"
import { MODES as MOTION_MODES } from "./measure-skill-build-motion.mjs"
import { END_CAP } from "./measure-skill-eval.mjs"
import { ARM_FULL, ARM_TOOLS, ARMS } from "./measure-skill-follow-session.mjs"
import { dollars, notRunSection, packageLines, ratio, section } from "./measure-skill-print.mjs"

/** The title of the report of a batch. */
const BATCH_TITLE = "# What sessions leave, with the skills and with the tools alone"
/** What the cell of the skill says for the arm that has no skills to load. */
const NO_SKILLS_CELL = "none to load"
/** The heading of the section of the table of a batch. */
const TASKS_HEADING = "## By task and arm"
/** The note under the heading of the table of a batch. */
const TASKS_NOTE =
  "Each row counts sessions, builds and nothing about how a build looks: that is for a person to read, blind."
/** The heads of the table of a batch. */
const BATCH_HEADERS = [
  "Task",
  "Arm",
  "Sessions that ran",
  "…at the cap of turns",
  "…with the skill loaded",
  "Builds kept",
  "…that changed no file",
]

/** The title of the text of the tasks' starting projects. */
const STARTS_TITLE = "# What the tasks start from"
/** The title of the text of the facts of the pages. */
const FACTS_TITLE = "# What the page check and the motion probe find on each page"
/** The note under the title of the facts: what they are and are not. */
const FACTS_NOTE =
  "Each cell counts what a program found on a page. None of it says how the page looks: that is for a person to read."
/** The title of the text of what the judge said. */
const JUDGE_TITLE = "# What the judge said"
/** The heading of the section of the cases the judge was not given. */
const JUDGE_LEFT_HEADING = "## Cases left out"
/** The title of the report of the choices. */
const REPORT_TITLE = "# What a person chose between pages built with the skills and without them"
/** The kinds of task, in the order the report gives them. */
const KINDS = ["direction", "redesign", "motion"]
/** The row that counts every kind together. */
const ALL_ROW = "all"
/** A choice that names neither arm: the person saw no difference, or the judge named none. */
const NO_ARM = "none"
/** The row of a table that stands for a task's starting project. */
const START_LABEL = "start"
/** What a cell says when a program found nothing to count. */
const NO_FINDING = "none"
/** What a cell says when the facts of a page are not in the file. */
const NO_FACTS = "no facts"
/** What a cell says when a number of a session was not read. */
const NOT_READ = "not read"
/** What the cell of a reading says when the judge gave none for the pair. */
const NO_READING = "no reading"
/** What a cell or a count says of a reading that gave no answer. */
const NO_ANSWER = "no answer"
/** What a cell says of a pair the person has not chosen on yet. */
const NO_CHOICE = "no choice yet"
/** The words of each arm, as the report names them. */
const ARM_WORDS = { [ARM_FULL]: "with the skills", [ARM_TOOLS]: "tools only" }
/** The words of a choice of the person that names no arm. */
const NO_ARM_WORDS = "no difference"
/** The words of a reading of the judge that names no arm. */
const JUDGE_NONE = "none"
/** The words of a session's ending. */
const ENDED_WORDS = { done: "finished", [END_CAP]: "at the cap of turns" }
/** The heads of the columns of the motion modes. */
const MODE_HEADERS = { motion: "With motion", reduced: "Reduced motion", plain: "Scripts off" }
/** The keys a choice may count under, in the order of the columns: each arm, no arm, and none made. */
const CHOICE_KEYS = [ARM_FULL, ARM_TOOLS, NO_ARM, undefined]
/** The heads of the table of the person's choices. */
const CHOSEN_HEADERS = ["Kind", "Pairs", "With the skills", "Tools only", "No difference", "No choice yet"]
/** The heads of the table of the judge's readings. */
const JUDGED_HEADERS = ["Kind", "Readings", "With the skills", "Tools only", "None", "No answer"]
/** The heads of the table of the pairs of a task, before the columns of the judge's readings. */
const PAIR_HEADERS = ["Pair", "Run", "Person", "Note"]
/** The heads of the columns of the judge's readings, one for each of `READING_ORDERS`. */
const READING_HEADERS = ["Judge, a first", "Judge, b first"]
/** The heads of the table of the results of a task, before the columns of the motion modes. */
const RESULT_HEADERS = ["Page", "Skill loaded", "Ended", "Turns", "Cost", "Files changed", "Check findings"]
/** The head of the column of the check's findings and the one of a page. */
const FACTS_HEADERS = ["Page", "Check findings"]
/** The headings of the sections of the report. */
const HEADING = {
  chosen: "## What the person chose",
  judged: "## What the judge chose",
  tasks: "## By task",
  left: "## Pairs left out",
  notRun: "## Sessions that did not run",
}

/** The note under the table of the judge's readings. */
const JUDGE_NOTE =
  "The judge saw pictures of the pages for `direction` and `redesign` and the files for `motion`, " +
  "and it decides nothing."

/** The sessions of a task in an arm. */
const sessionsOf = (sessions, task, arm) => sessions.filter((one) => one.task === task && one.arm === arm)

/** The models the sessions name, as `{ name: sessions }`. */
const modelsOf = (sessions) =>
  Object.fromEntries(
    tally(
      sessions.filter((one) => one.model !== undefined),
      (one) => one.model,
    ),
  )

/** The lines of the header of a batch after its title: what was run, with what, and how much of it ran. */
function batchLines(data) {
  const { sessions } = data
  const ran = sessions.filter((one) => one.ran).length
  const cost = sessions.reduce((total, one) => total + (one.cost ?? 0), 0)
  const seconds = sessions.reduce((total, one) => total + (one.seconds ?? 0), 0)
  return [
    ...packageLines(data, modelsOf(sessions)),
    `- Tasks: ${data.tasks.length}; ${data.runs} runs each in each arm, capped at ${data.turns} turns`,
    `- Sessions: ${sessions.length}, of which ${ran} ran and ${sessions.length - ran} did not; ` +
      `${dollars(cost)} at list price; ${Math.round(seconds)} seconds in all`,
  ]
}

/** The header of a batch: its title, then `batchLines`. */
const batchHeader = (data) => [BATCH_TITLE, "", ...batchLines(data)].join("\n")

/** The row of a task in an arm: how many of its sessions ran, ended at the cap, loaded the skill and left a build. */
function batchRow(data, task, arm) {
  const mine = sessionsOf(data.sessions, task.id, arm)
  const ran = mine.filter((one) => one.ran)
  const built = mine.filter((one) => one.build !== undefined)
  return [
    task.id,
    arm,
    ratio(ran.length, mine.length),
    ratio(ran.filter((one) => one.ended === END_CAP).length, ran.length),
    arm === ARM_TOOLS ? NO_SKILLS_CELL : ratio(ran.filter((one) => one.skill === true).length, ran.length),
    ratio(built.length, ran.length),
    ratio(built.filter((one) => one.changed.length === 0).length, built.length),
  ]
}

/** The line of a session that did not run: its task, arm and run, and the first line of why. */
const notRunLine = (one) => `- \`${one.task}\`, ${one.arm}, run ${one.index + 1}: ${firstLine(one.reason)}`

/**
 * The report of a batch, as Markdown with no final line break. `data` is what the sessions file holds: the package's
 * `plugin` (`{ name, version }`) and `skills`, `claude` (the command's version, if it is known), the `tasks`, the
 * `runs` of each in each arm, the cap of `turns` and the `sessions` (see `buildSessionOf`, with `build` and `changed`
 * on those that left a build). The sections come in a fixed order: a header, one table with a row for each task and
 * arm, and the sessions that did not run. A count out of 0 is `none`. It judges nothing: no cell says how a build
 * looks.
 */
export function batchText(data) {
  const rows = data.tasks.flatMap((task) => ARMS.map((arm) => batchRow(data, task, arm)))
  const notRun = data.sessions.filter((one) => !one.ran).map(notRunLine)
  return [
    batchHeader(data),
    [TASKS_HEADING, "", TASKS_NOTE, "", table(BATCH_HEADERS, rows)].join("\n"),
    notRunSection(notRun),
  ].join("\n\n")
}

/** The text of a reason a program did not run. */
const notRunText = (reason) => `not run: ${reason}`

/**
 * The findings of one page check as a cell or a line: each kind that is not 0 with its count, `none` when no kind has
 * one, `not run: <reason>` for a check that did not run and `no facts` when there is no check.
 */
function findingsText(check) {
  if (check === undefined) return NO_FACTS
  if (check.notRun !== undefined) return notRunText(check.notRun)
  const found = Object.entries(check.findings).filter(([, count]) => count > 0)
  return found.length === 0 ? NO_FINDING : found.map(([kind, count]) => `${kind} ${count}`).join(", ")
}

/** The counts of one mode of the motion probe, as the facts table gives them. */
const modeCell = (mode) =>
  mode.notRun === undefined
    ? `travelled ${mode.travelled}, hidden ${mode.hidden} of ${mode.watched}`
    : notRunText(mode.notRun)

/** The cell of one mode of a page's motion probe: `no facts` when the page has none, the reason when it did not run. */
function motionCell(motion, name) {
  if (motion === undefined || (motion.notRun === undefined && motion[name] === undefined)) return NO_FACTS
  return motion.notRun === undefined ? modeCell(motion[name]) : notRunText(motion.notRun)
}

/** The counts of one mode in full, as a line of the text of the starts. */
function modeLine(mode) {
  if (mode.notRun !== undefined) return notRunText(mode.notRun)
  const counts = `watched ${mode.watched}, changed ${mode.changed}, travelled ${mode.travelled}, hidden ${mode.hidden}`
  return mode.travelled > 0 ? `${counts}; movers: ${mode.movers.join(", ")}` : counts
}

/** The lines of one task of the starts: its heading, what its page is, the check and, for a probe, each mode. */
function startLines({ task, check, motion }) {
  const loads = check.loads === undefined ? "" : ` (over ${check.loads} loads)`
  const lines = [`## ${task.id}`, "", task.start, "", `- Page check: ${findingsText(check)}${loads}`]
  if (motion === undefined) return lines
  if (motion.notRun !== undefined) return [...lines, `- Motion probe: ${notRunText(motion.notRun)}`]
  return [
    ...lines,
    ...MOTION_MODES.map((name) => `- Motion probe, ${MODE_HEADERS[name].toLowerCase()}: ${modeLine(motion[name])}`),
  ]
}

/**
 * The text of the starting projects of tasks, as Markdown with no final line break. `starts` is `[{ task, check,
 * motion }]`: the task, what `checkOf` gave on its starting page and, for a task with a probe, what `motionOf` gave.
 * It gives, for each task, its id, its `start` in words, the findings of the check by kind over its loads and, for a
 * probe, the counts of each mode and the movers where something travelled. What did not run is said with its reason.
 */
export function startsText(starts) {
  return [STARTS_TITLE, ...starts.map((start) => startLines(start).join("\n"))].join("\n\n")
}

/** The cells of a page's facts: the check's findings, and for a task with a probe one cell for each mode. */
const factsCells = (task, facts) => [
  findingsText(facts?.check),
  ...(task.probe === undefined ? [] : MOTION_MODES.map((name) => motionCell(facts?.motion, name))),
]

/** The heads of the facts of a task: the page, the findings and, for a task with a probe, each mode. */
const factsHeaders = (task, headers) => [
  ...headers,
  ...(task.probe === undefined ? [] : MOTION_MODES.map((name) => MODE_HEADERS[name])),
]

/** What a build is called in a table: its arm and its run's number. */
const buildLabel = (session) => `${session.arm}, run ${session.index + 1}`

/** The sessions of a task that left a build, in the order the sessions file holds them. */
const builtOf = (sessions, task) => sessions.filter((one) => one.task === task.id && one.build !== undefined)

/**
 * The facts of the pages, as Markdown with no final line break: one table for each task of `tasks` that has a session,
 * with a row for its start and one for each build (`<arm>, run <n>`). `data` is `{ tasks, sessions, facts }`, `facts`
 * being what the facts file holds, `{ starts: { [task]: Facts }, builds: { [build]: Facts } }`, a Facts being `{
 * check, motion? }`. The columns are the findings of the check (the kinds that are not 0, `none`, or the reason it did
 * not run) and, for a task with a probe, each mode as `travelled <n>, hidden <n> of <watched>`.
 */
export function factsText({ tasks, sessions, facts }) {
  const tables = tasks
    .filter((task) => sessions.some((one) => one.task === task.id))
    .map((task) => {
      const rows = [
        [START_LABEL, ...factsCells(task, facts.starts?.[task.id])],
        ...builtOf(sessions, task).map((one) => [buildLabel(one), ...factsCells(task, facts.builds?.[one.build])]),
      ]
      return [`## ${task.id}`, "", table(factsHeaders(task, FACTS_HEADERS), rows)].join("\n")
    })
  return [FACTS_TITLE, FACTS_NOTE, ...tables].join("\n\n")
}

/** The line of a pair that was left out (`key.left` holds `{ task, index, why }`): its task, its run and why. */
const leftLine = (one) => `- \`${one.task}\`, run ${one.index + 1}: ${one.why}`

/** The text of the pairs a call drew, with no final line break: how many there are and each pair left out. */
export function pairsText({ blind, key }) {
  return [`${blind.pairs.length} pairs drawn, ${key.left.length} left out.`, ...key.left.map(leftLine)].join("\n")
}

/**
 * The text of what the judge said, as Markdown with no final line break. `readings` is every reading, `{ ran, choice? }`
 * (see `reportText`); `left` is `[{ id, why }]`, the cases that could not be made; `cost` and `seconds` are what the
 * sessions took. It counts the readings with an answer (a side, or none), those with no answer and those that did not
 * run, and lists the cases left out. It names no arm: which side was which stays in the key.
 */
export function judgeText({ readings, left, cost, seconds }) {
  const notRan = readings.filter((one) => one.ran !== true).length
  const answered = readings.filter((one) => one.ran === true && one.choice !== null && one.choice !== undefined).length
  const unanswered = readings.length - notRan - answered
  const lines = left.map((one) => `- \`${one.id}\`: ${one.why}`)
  return [
    [
      JUDGE_TITLE,
      "",
      `- Readings: ${readings.length}; ${answered} with an answer, ${unanswered} with no answer, ${notRan} not run`,
      `- Sessions: ${dollars(cost)} at list price; ${Math.round(seconds)} seconds in all`,
    ].join("\n"),
    section(JUDGE_LEFT_HEADING, undefined, lines.join("\n")),
  ].join("\n\n")
}

/** The text that says the report is held back: `pending` of `total` pairs have no choice yet. */
export function heldBackText(pending, total) {
  return (
    `${pending} of ${total} pairs have no choice yet. The report names the arms, so it is held back until every pair ` +
    "has one; --early gives it now."
  )
}

/** The words for a choice: an arm, no difference, or no choice yet. */
const choiceWords = (choice) =>
  choice === undefined ? NO_CHOICE : choice === NO_ARM ? NO_ARM_WORDS : ARM_WORDS[choice]

/** The arm a judge's reading names for a pair, or nothing when it did not run or gave no answer. */
function answerOf(reading, pair, key) {
  if (reading.ran !== true) return undefined
  if (reading.choice === NO_ARM) return NO_ARM
  return reading.choice === "a" || reading.choice === "b" ? key.ids[pair[reading.choice]].arm : undefined
}

/** The pairs as the report reads them: the pair, its kind, the person's choice and note, and the judge's readings. */
function pairsOf({ blind, key, choices, judge }) {
  const chosen = chosenOf(blind, key, choices)
  return blind.pairs.map((pair, at) => ({
    id: pair.id,
    task: pair.task,
    kind: pair.kind,
    index: chosen[at].index,
    choice: chosen[at].choice,
    note: chosen[at].note,
    readings: (judge?.[pair.id] ?? []).map((reading) => ({
      order: reading.order,
      answer: answerOf(reading, pair, key),
    })),
  }))
}

/** The rows of a table of choices: one for each kind, then one for all. `items` is `[{ kind, choice }]`. */
function choiceRows(items) {
  const rowOf = (label, mine) => [
    label,
    mine.length,
    ...CHOICE_KEYS.map((key) => mine.filter((one) => one.choice === key).length),
  ]
  return [
    ...KINDS.map((kind) =>
      rowOf(
        kind,
        items.filter((one) => one.kind === kind),
      ),
    ),
    rowOf(ALL_ROW, items),
  ]
}

/** The section of what the person chose. */
function chosenSection(pairs) {
  return [HEADING.chosen, "", table(CHOSEN_HEADERS, choiceRows(pairs))].join("\n")
}

/**
 * The sentence that sets the judge against the person: of the pairs that have the person's choice and two readings
 * with an answer, in how many both readings are the person's choice, in how many one is and in how many none.
 */
function agreementOf(pairs) {
  const both = pairs.filter(
    (one) =>
      one.choice !== undefined &&
      one.readings.length === READING_ORDERS.length &&
      one.readings.every((r) => r.answer !== undefined),
  )
  const agreeing = (count) =>
    both.filter((one) => one.readings.filter((r) => r.answer === one.choice).length === count).length
  const [noun, verb] = both.length === 1 ? ["pair", "has"] : ["pairs", "have"]
  return (
    `Of the ${both.length} ${noun} that ${verb} the person's choice and two readings with an answer, ` +
    `both readings are the person's choice in ${agreeing(2)}, one is in ${agreeing(1)} and none is in ${agreeing(0)}.`
  )
}

/** The section of what the judge chose: a row for each kind of its readings, the sentence and the note. */
function judgedSection(pairs) {
  const readings = pairs.flatMap((pair) => pair.readings.map((one) => ({ kind: pair.kind, choice: one.answer })))
  return [HEADING.judged, "", table(JUDGED_HEADERS, choiceRows(readings)), "", agreementOf(pairs), "", JUDGE_NOTE].join(
    "\n",
  )
}

/** The words of a judge's reading, or `no reading` for an order with none. */
function readingWords(pair, order) {
  const reading = pair.readings.find((one) => one.order === order)
  if (reading === undefined) return NO_READING
  if (reading.answer === undefined) return NO_ANSWER
  return reading.answer === NO_ARM ? JUDGE_NONE : choiceWords(reading.answer)
}

/** The table of the pairs of a task, with the judge's readings in each order when `judged`. */
function taskPairsTable(pairs, judged) {
  const rows = pairs.map((pair) => [
    pair.id,
    pair.index + 1,
    choiceWords(pair.choice),
    pair.note,
    ...(judged ? READING_ORDERS.map((order) => readingWords(pair, order)) : []),
  ])
  return table([...PAIR_HEADERS, ...(judged ? READING_HEADERS : [])], rows)
}

/** The cells of a session that left a build: whether its skill was loaded, how it ended, its turns, cost and files. */
const sessionCells = (session) => [
  session.arm === ARM_TOOLS ? NO_SKILLS_CELL : session.skill ? "yes" : "no",
  ENDED_WORDS[session.ended] ?? session.ended ?? NOT_READ,
  session.turns ?? NOT_READ,
  session.cost === undefined ? NOT_READ : dollars(session.cost),
  session.changed.length,
]

/** The table of the results of a task: its start and each of its builds, with the facts of each. */
function taskResultsTable(task, sessions, facts) {
  const startCells = RESULT_HEADERS.slice(1, -1).map(() => "")
  const rows = [
    [START_LABEL, ...startCells, ...factsCells(task, facts?.starts?.[task.id])],
    ...builtOf(sessions, task).map((one) => [
      buildLabel(one),
      ...sessionCells(one),
      ...factsCells(task, facts?.builds?.[one.build]),
    ]),
  ]
  return table(factsHeaders(task, RESULT_HEADERS), rows)
}

/** The section of one task: what it starts from, its pairs and its results. */
function taskSection(task, pairs, data, judged) {
  const mine = pairs.filter((pair) => pair.task === task.id)
  return [
    `### ${task.id}`,
    task.start,
    taskPairsTable(mine, judged),
    taskResultsTable(task, data.sessions, data.facts),
  ].join("\n\n")
}

/**
 * The report of what a person chose, as Markdown with no final line break. `data` is what the sessions file holds
 * (see `batchText`; `tasks` are those with a session) and `blind` and `key` (see `blindOf`), with `facts` (see
 * `factsText`), `choices` (what the compare server wrote) and `judge` (`{ [pair]: [{ order, basis, ran, choice?,
 * reason? }] }`) where there are some. The sections come in a fixed order: the header of the batch, what the person
 * chose, what the judge chose (when `judge` holds a reading), each task with its pairs and its results, the pairs that
 * were left out and the sessions that did not run (each when there are any). It counts and judges nothing: the arms
 * are "with the skills" and "tools only".
 */
export function reportText(data) {
  const pairs = pairsOf(data)
  const judged = pairs.some((pair) => pair.readings.length > 0)
  const notRun = data.sessions.filter((one) => !one.ran).map(notRunLine)
  const left = data.key.left.map(leftLine)
  return [
    [REPORT_TITLE, "", ...batchLines(data)].join("\n"),
    chosenSection(pairs),
    ...(judged ? [judgedSection(pairs)] : []),
    [HEADING.tasks, ...data.tasks.map((task) => taskSection(task, pairs, data, judged))].join("\n\n"),
    ...(left.length > 0 ? [section(HEADING.left, undefined, left.join("\n"))] : []),
    ...(notRun.length > 0 ? [section(HEADING.notRun, undefined, notRun.join("\n"))] : []),
  ].join("\n\n")
}
