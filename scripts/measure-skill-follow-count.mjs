import { tally } from "./measure-shared.mjs"
import { END_CAP, END_DONE } from "./measure-skill-eval.mjs"
import { ARM_FULL, ARM_TOOLS, heldOf } from "./measure-skill-follow-session.mjs"

/** The group of the sessions of the arm with the skills, named as the arm is. */
export const GROUP_FULL = ARM_FULL
/** The group of the sessions that ran in the arm with the skills and in which the task's skill was loaded. */
export const GROUP_LOADED = "loaded"
/** The group of the sessions that ran in the arm with the skills and in which the task's skill was not loaded. */
export const GROUP_UNLOADED = "unloaded"
/** The group of the sessions of the arm without the skills, named as the arm is. */
export const GROUP_TOOLS = ARM_TOOLS
/** The groups, in the order they are reported. */
export const GROUPS = [GROUP_FULL, GROUP_LOADED, GROUP_UNLOADED, GROUP_TOOLS]
/** The ways a session that ran ended. */
const ENDS = [END_DONE, END_CAP]

/** A sum of a list of numbers. */
const sum = (values) => values.reduce((total, value) => total + value, 0)

/** The ids of a task's graders: those read from the record, then those read from the final message. */
const graderIds = (task) => [...task.record.map((grader) => grader.id), ...task.message.map((grader) => grader.id)]

/** What a grader gave over the sessions that ran: how many it held in, of how many, and how many readings differed. */
function graderCount(ran, id) {
  const given = ran.map((session) => heldOf(session, id)).filter((one) => one !== undefined)
  return {
    held: given.filter((one) => one.held).length,
    of: given.length,
    differ: given.filter((one) => one.differ === true).length,
  }
}

/** The sums of the counts of one grader over several groups of sessions. */
const pooled = (counts) => ({
  held: sum(counts.map((count) => count.held)),
  of: sum(counts.map((count) => count.of)),
  differ: sum(counts.map((count) => count.differ)),
})

/**
 * What the measurement's own check of the page left gave over the sessions that ran: `of` those whose check ran,
 * `clean` those among them with no finding, and `notRun` those whose check did not run or was not made.
 */
function leftCount(ran) {
  const checked = ran.filter((session) => typeof session.left?.overflow === "number")
  return {
    clean: checked.filter((session) => session.left.overflow === 0).length,
    of: checked.length,
    notRun: ran.length - checked.length,
  }
}

/** The sessions of one task in each group. A session that did not run is in `full` or `tools` only. */
function groupsOf(sessions) {
  const full = sessions.filter((session) => session.arm === ARM_FULL)
  const skillLoaded = (session) => session.ran && session.skill
  return {
    [GROUP_FULL]: full,
    [GROUP_LOADED]: full.filter(skillLoaded),
    [GROUP_UNLOADED]: full.filter((session) => session.ran && !session.skill),
    [GROUP_TOOLS]: sessions.filter((session) => session.arm === ARM_TOOLS),
  }
}

/** The counts of one group of a task's sessions. */
function groupEntry(task, group) {
  const ran = group.filter((session) => session.ran)
  const entry = {
    runs: group.length,
    ran: ran.length,
    skill: ran.filter((session) => session.skill).length,
    graders: Object.fromEntries(graderIds(task).map((id) => [id, graderCount(ran, id)])),
  }
  if (task.left !== undefined) entry.left = leftCount(ran)
  return entry
}

/** The entry of one task: its fields, the ids of its graders and the counts of each group. */
function taskEntry(task, sessions) {
  const groups = groupsOf(sessions)
  return {
    id: task.id,
    skill: task.skill,
    language: task.language,
    engine: task.engine,
    planted: task.planted,
    graders: graderIds(task),
    groups: Object.fromEntries(GROUPS.map((name) => [name, groupEntry(task, groups[name])])),
  }
}

/** The entry of one skill: the counts of its tasks' graders, pooled in each group. */
function skillEntry(skill, entries) {
  const graders = [...new Set(entries.flatMap((entry) => entry.graders))]
  const groupOf = (name) =>
    Object.fromEntries(
      graders.map((id) => [
        id,
        pooled(
          entries.filter((entry) => id in entry.groups[name].graders).map((entry) => entry.groups[name].graders[id]),
        ),
      ]),
    )
  return { skill, graders, groups: Object.fromEntries(GROUPS.map((name) => [name, groupOf(name)])) }
}

/** Every message grader of a session that ran whose two readings differ, as the lines the report lists. */
function differOf(session) {
  return Object.entries(session.message)
    .filter(([id]) => heldOf(session, id).differ === true)
    .map(([grader, reading]) => ({
      task: session.task,
      arm: session.arm,
      index: session.index,
      grader,
      pattern: reading.pattern,
      judge: reading.judge,
      ...(reading.votes === undefined ? {} : { votes: reading.votes }),
    }))
}

/** How many message graders of the sessions that ran the judge gave no verdict on. */
const unjudgedIn = (ran) =>
  sum(ran.map((session) => Object.values(session.message).filter((reading) => reading.judge === undefined).length))

/** The counts over all the sessions of a batch. */
function sessionsEntry(sessions) {
  const ran = sessions.filter((session) => session.ran)
  const ended = tally(ran, (session) => session.ended)
  const models = tally(
    sessions.filter((session) => session.model !== undefined),
    (session) => session.model,
  )
  return {
    all: sessions.length,
    ran: ran.length,
    notRun: sessions
      .filter((session) => !session.ran)
      .map((session) => ({ task: session.task, arm: session.arm, index: session.index, reason: session.reason })),
    ended: Object.fromEntries(ENDS.map((end) => [end, ended.get(end) ?? 0])),
    models: Object.fromEntries(models),
    cost: sum(sessions.map((session) => session.cost ?? 0)),
    judgeCost: sum(sessions.map((session) => session.judgeCost ?? 0)),
    seconds: sum(sessions.map((session) => session.seconds ?? 0)),
  }
}

/**
 * What the sessions of a batch count to. `tasks` are the tasks and `sessions` what `followSessionOf` gave, each of
 * which may also carry `left`: `{ overflow }`, the findings of the measurement's own check of the page the task
 * names, or `{ notRun }`, why the check did not run. A session of a task that is not in `tasks` throws.
 *
 * The result has `tasks`, `skills`, `differ`, `unjudged` and `sessions`. Each entry of `tasks` has the task's fields,
 * the ids of its graders and four groups: `full` (the arm with the skills), `loaded` and `unloaded` (the sessions of
 * `full` in which the task's skill was and was not loaded) and `tools` (the arm without the skills). `loaded` and
 * `unloaded` hold only sessions that ran, so a session that did not run is in `full` or `tools` alone. A group has how
 * many sessions it `runs`, how many `ran`, in how many of those the task's `skill` was loaded, and for each grader
 * `{ held, of, differ }` over the sessions that ran; a session whose two readings differ is not held and is in `of`.
 * A task with `left` has `left: { clean, of, notRun }` in each group over the sessions that ran, `of` being those
 * whose check ran. Each entry of `skills` pools the graders of the skill's tasks, in each group. `differ` lists every
 * message grader of a session whose pattern and judge gave different readings, each with the judge's `votes` when its
 * reading has them, `unjudged` counts the message graders
 * the judge gave no verdict on, and `sessions` has the totals.
 */
export function countFollow(tasks, sessions) {
  const known = new Set(tasks.map((task) => task.id))
  for (const session of sessions) {
    if (!known.has(session.task)) throw new Error(`a session is of the task ${session.task}, which is not a task`)
  }
  const entries = tasks.map((task) =>
    taskEntry(
      task,
      sessions.filter((session) => session.task === task.id),
    ),
  )
  const ran = sessions.filter((session) => session.ran)
  return {
    tasks: entries,
    skills: [...new Set(tasks.map((task) => task.skill))].map((skill) =>
      skillEntry(
        skill,
        entries.filter((entry) => entry.skill === skill),
      ),
    ),
    differ: ran.flatMap(differOf),
    unjudged: unjudgedIn(ran),
    sessions: sessionsEntry(sessions),
  }
}
