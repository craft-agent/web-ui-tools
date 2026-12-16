import { loadGrader } from "./measure-skill-cases.mjs"
import { END_FAILED, endOf } from "./measure-skill-eval.mjs"
import { skillName } from "./measure-skill-trace.mjs"
import { firstLine } from "./measure-shared.mjs"

/** Why a session is not run: the command kept no trace of it. */
export const NO_TRACE = "no_trace"
/** Why a session is not run: its graders and its trace do not name the same skills. */
export const READINGS_DIFFER = "readings_differ"

/**
 * What one run of a request gave, as a session. `run` is a run of a result (see `runsOf`), `trace` what `readTrace`
 * gave of its trace, or nothing when there is none, `plugin` the plugin's name and `skills` the package's skills.
 *
 * Which skills were loaded is read twice from the session's own record: from the calls of the `Skill` tool in the
 * trace, a call that was refused left out, and from the graders of the command, one for each skill. A session ran
 * when its run finished or reached its cap of turns and the two readings name the same skills. It then has `ended`,
 * `loaded` (the package's skills, in the order they were first loaded), `others` (any other skill it loaded, as it was
 * called) and `firstTurn` (the turn of the first load of a skill of the package, or nothing). A session that did not
 * run has a `reason`: `NO_TRACE`, `READINGS_DIFFER` (with both readings, as `loaded` and `graded`), or `failed: ` and the
 * first line of the error of a run that ended in any other way.
 */
export function sessionOf(run, trace, { plugin, skills }) {
  const session = {
    request: run.case,
    index: run.index,
    model: trace?.model,
    turns: run.turns,
    cost: run.cost,
    seconds: run.seconds,
  }
  const ended = endOf(run.error)
  if (ended === END_FAILED) return { ...session, ran: false, reason: `${END_FAILED}: ${firstLine(run.error)}` }
  if (trace === undefined) return { ...session, ran: false, reason: NO_TRACE }
  const loaded = []
  const others = []
  let firstTurn
  for (const call of trace.calls) {
    if (call.skill === undefined || call.failed === true) continue
    const name = skillName(call.skill, plugin)
    if (!skills.includes(name)) {
      if (!others.includes(call.skill)) others.push(call.skill)
      continue
    }
    if (!loaded.includes(name)) loaded.push(name)
    firstTurn ??= call.turn
  }
  const graded = skills.filter((skill) => run.graders[loadGrader(skill)] === true)
  const same = graded.length === loaded.length && graded.every((skill) => loaded.includes(skill))
  if (!same) return { ...session, ran: false, reason: READINGS_DIFFER, loaded, graded }
  return { ...session, ran: true, ended, loaded, others, firstTurn }
}
