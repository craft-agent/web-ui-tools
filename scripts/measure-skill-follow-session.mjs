import { TOOL_SEPARATOR, pluginToolPrefix } from "./measure-skill-cases.mjs"
import { sessionOf } from "./measure-skill-load-session.mjs"

/** The arm that runs the package as it is published. */
export const ARM_FULL = "full"
/** The arm that runs a copy of the package without its skills, so that its tools stay. */
export const ARM_TOOLS = "tools"
/** The arms of a task, in the order they are reported. */
export const ARMS = [ARM_FULL, ARM_TOOLS]

/** The name of the command's grader that judges a message grader. */
export const judgeGrader = (id) => `judge-${id}`

/** The name of a tool as the graders read it: a tool of the plugin by its bare id, any other tool as it is. */
function toolName(name, plugin) {
  if (!name.startsWith(pluginToolPrefix(plugin))) return name
  return name.slice(name.lastIndexOf(TOOL_SEPARATOR) + TOOL_SEPARATOR.length)
}

/** The calls of a session as the record graders read them: those that did not fail, each with a bare tool name. */
function recordOf(trace, plugin) {
  return trace.calls
    .filter((call) => call.failed !== true)
    .map((call) => ({ turn: call.turn, tool: toolName(call.tool, plugin), input: call.input }))
}

/** Whether a record grader holds over the calls; a grader that throws does not hold. */
function recordHeld(grader, calls) {
  try {
    return grader.held(calls) === true
  } catch {
    return false
  }
}

/** Whether a message grader's pattern holds over the final message: `present` matches it, or `absent` does not. */
function patternHeld(grader, said) {
  if (grader.present !== undefined) return said.search(grader.present) !== -1
  return said.search(grader.absent) === -1
}

/** A verdict of the command's judge: `true` or `false`, or nothing for any other value. */
const verdictOf = (value) => (typeof value === "boolean" ? value : undefined)

/**
 * What one run of a task gave, as a session of an arm. `run`, `trace`, `plugin` and `skills` are what `sessionOf` takes,
 * which decides whether the session ran and which skills it loaded; `arm` is the arm the run was in. The session has
 * `task`, the task's id, in place of `request`, and `arm`. A session that did not run keeps `ran: false` and its
 * `reason`, and nothing more: it has no `skill`, `record`, `message`, `said` or `judgeCost`, so no grader reads it and
 * the counts list it as not run. A session that ran also has `skill` (whether the task's skill was loaded); `record`, what each record
 * grader of the task gave over the calls that did not fail, with a tool of the plugin under its bare id; `message`,
 * for each message grader whether its `pattern` holds over the final message and what the command's `judge` gave
 * (`true`, `false`, or nothing when it gave no verdict), and the judge's `votes` (one boolean for each vote, from
 * `run.votes`), a key a reading leaves out when the run has none; and `said` and `judgeCost`.
 */
export function followSessionOf(run, trace, task, { plugin, skills, arm }) {
  const { request, ...session } = sessionOf(run, trace, { plugin, skills })
  const own = { task: task.id, ...session, arm }
  if (!own.ran) return own
  const calls = recordOf(trace, plugin)
  const said = trace.said ?? ""
  return {
    ...own,
    skill: own.loaded.includes(task.skill),
    record: Object.fromEntries(task.record.map((grader) => [grader.id, recordHeld(grader, calls)])),
    message: Object.fromEntries(
      task.message.map((grader) => {
        const votes = run.votes?.[judgeGrader(grader.id)]
        return [
          grader.id,
          {
            pattern: patternHeld(grader, said),
            judge: verdictOf(run.graders[judgeGrader(grader.id)]),
            ...(votes === undefined ? {} : { votes }),
          },
        ]
      }),
    ),
    said: trace.said,
    judgeCost: run.judgeCost,
  }
}

/**
 * What a grader gave in a session that ran, or nothing when the session has no grader of that id. A record grader
 * gives `{ held }`. A message grader gives `{ held, differ }`: it holds when its pattern and the judge both say so, and
 * the readings differ when both are there and not the same. A message grader the judge gave no verdict on gives its
 * pattern as `held`, `differ: false` and `unjudged: true`.
 */
export function heldOf(session, id) {
  if (session.record?.[id] !== undefined) return { held: session.record[id] }
  const reading = session.message?.[id]
  if (reading === undefined) return undefined
  if (reading.judge === undefined) return { held: reading.pattern, differ: false, unjudged: true }
  return { held: reading.pattern && reading.judge === true, differ: reading.pattern !== reading.judge }
}
