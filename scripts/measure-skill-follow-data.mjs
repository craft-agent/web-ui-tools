import { judgeGrader } from "./measure-skill-follow-session.mjs"

/**
 * The case of a task as the command runs it: its id, its request and the judged graders of its final message, each
 * named by `judgeGrader` and given the criteria of the message grader it judges. The graders read from the session's
 * record and by pattern are not part of it, since the command does not run them.
 */
export const caseOf = (task) => ({
  id: task.id,
  request: task.request,
  judged: task.message.map((grader) => ({ name: judgeGrader(grader.id), criteria: grader.criteria })),
})

/**
 * A message grader as data, which JSON can hold: its `id` and `criteria`, and its pattern as the pattern's `source`
 * and `flags`, under `present` when the pattern must match the message and under `absent` when it must not.
 */
function graderData(grader) {
  const { id, present, absent, criteria } = grader
  const pattern = present ?? absent
  return { id, [present === undefined ? "absent" : "present"]: pattern.source, flags: pattern.flags, criteria }
}

/**
 * A task as data, which JSON can hold, for the file `--out` names: its fields, with each record grader reduced to its
 * `id` (its `held` is a function) and each message grader as `graderData` gives it.
 */
export const taskData = (task) => ({
  ...task,
  record: task.record.map(({ id }) => ({ id })),
  message: task.message.map(graderData),
})
