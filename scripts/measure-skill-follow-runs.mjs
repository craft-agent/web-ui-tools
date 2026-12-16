import { copyFileSync } from "node:fs"
import { join } from "node:path"
import { CLI_FILE } from "./check-shared.mjs"
import { followSessionOf } from "./measure-skill-follow-session.mjs"
import { leftOf } from "./measure-skill-follow-plants.mjs"
import { openKept } from "./measure-skill-trace.mjs"
import { traceOf } from "./measure-skill-run.mjs"

/** Why the page a session left was not checked: the directory the session worked in was not found. */
export const NO_WORKSPACE = "no_workspace"

/**
 * The sessions of the runs a group's result holds, in the runs' order, as `followSessionOf` gives them. `ended` is the
 * runs of the result (see `runsOf`) and `batch` the tasks the group ran; a run of a case that is no task of `batch`
 * throws an error that names the group by `name`, as the progress lines give it. `arm`, `plugin` and `skills` are those
 * of `followSessionOf`. `state` is the state directory the page a session left is checked with.
 *
 * A session that ran and whose task has `left` also has `left`: what `leftOf` gives for the directory the session
 * worked in, or `{ notRun: NO_WORKSPACE }` when that directory is not found. Finding it opens up the directory the run
 * was kept in (see `openKept`). When `keepDirectory` is given, the trace of each run that has one is copied there as
 * `<arm>-<case>-<run>.jsonl`; no trace is moved or removed. `left` stands in for `leftOf`.
 */
export async function sessionsOfRuns(ended, { batch, name, arm, plugin, skills, state, keepDirectory, left = leftOf }) {
  const sessions = []
  for (const run of ended) {
    const task = batch.find((one) => one.id === run.case)
    if (task === undefined) throw new Error(`the command gave a run of ${run.case}, which is no task of ${name}`)
    const trace = traceOf(run)
    const session = followSessionOf(run, trace, task, { plugin, skills, arm })
    if (session.ran && task.left !== undefined) {
      const directory = openKept(run.trace)
      session.left =
        directory === undefined
          ? { notRun: NO_WORKSPACE }
          : await left(directory, task.left.page, { cli: CLI_FILE, stateDir: state })
    }
    sessions.push(session)
    if (trace !== undefined && keepDirectory !== undefined) {
      copyFileSync(run.trace, join(keepDirectory, `${arm}-${run.case}-${run.index + 1}.jsonl`))
    }
  }
  return sessions
}
