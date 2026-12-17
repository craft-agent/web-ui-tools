import { copyFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { notRun, stateDir } from "./check-shared.mjs"
import { PROJECTS, TASKS } from "./fixtures/measure/skill-build/index.mjs"
import {
  BUILDS_DIR,
  NO_WORKSPACE,
  SESSIONS_FILE,
  TRACES_DIR,
  alreadyHeld,
  buildSessionOf,
  keepBuild,
  readSessions,
  writeSessions,
} from "./measure-skill-build-collect.mjs"
import { batchText } from "./measure-skill-build-print.mjs"
import { MEASUREMENT, endedBy, openRun, runCases, runScope } from "./measure-skill-build-run.mjs"
import { COPY_GROUPS, groupKey, groupName } from "./measure-skill-follow-copies.mjs"
import {
  agreementText,
  notStartedLine,
  progress,
  ranLine,
  requireBuild,
  requireEngine,
  traceOf,
  usage,
} from "./measure-skill-run.mjs"
import { openKept, removeKept } from "./measure-skill-trace.mjs"

/** How long a session may take, in seconds. */
const SESSION_SECONDS = 1800

/** The groups of copies that run the batch: each arm asked for that has the engine, in `COPY_GROUPS`' order. */
const groupsOf = (arms) => COPY_GROUPS.filter((group) => group.engine && arms.includes(group.arm))

/**
 * The sessions a call would run, as `{ task, arm, index }`, for each task, each arm that has the engine and each run;
 * the arms in `COPY_GROUPS`' order are those the call keeps.
 */
function plannedSessions({ tasks, arms, runs }) {
  return groupsOf(arms).flatMap((group) =>
    tasks.flatMap((task) => Array.from({ length: runs }, (_, index) => ({ task: task.id, arm: group.arm, index }))),
  )
}

/**
 * The sessions of the runs a group's result holds, in the runs' order, as `buildSessionOf` gives them. A session that
 * ran also has what `keepBuild` gives, from the directory it worked in (opened up, see `openKept`), or
 * `noBuild: NO_WORKSPACE` when that directory is not found. The trace of each run that has one is copied to
 * `<dir>/traces/<arm>-<task>-<n>.jsonl`. A run of a case that is no task of the group throws an error that names it.
 */
function sessionsOfRuns(ended, { batch, name, arm, plugin, skills, dir }) {
  const sessions = []
  for (const run of ended) {
    const task = batch.find((one) => one.id === run.case)
    if (task === undefined) throw new Error(`the command gave a run of ${run.case}, which is no task of ${name}`)
    const trace = traceOf(run)
    const session = buildSessionOf(run, trace, task, { plugin, skills, arm })
    if (session.ran) {
      const workspace = openKept(run.trace)
      if (workspace === undefined) session.noBuild = NO_WORKSPACE
      else Object.assign(session, keepBuild(dir, session, workspace, join(PROJECTS, task.project)))
    }
    if (trace !== undefined) copyFileSync(run.trace, join(dir, TRACES_DIR, `${arm}-${task.id}-${run.index + 1}.jsonl`))
    sessions.push(session)
  }
  return sessions
}

/** Ends the run as a usage error when the directory already holds a session this call would run. */
function refuseHeld(dir, planned, held) {
  const already = alreadyHeld(held, planned)
  if (already.length > 0) usage(`${dir} already holds sessions this call would run again: ${already.join(", ")}`)
}

/** The batch: the sessions of every task in the arms asked for, whose builds and traces are kept in `dir`. */
export async function runBatch(flags, argv) {
  const { dir, runs, turns, jobs, model, maxCost, claude, arms, tasks, agreed } = flags
  requireBuild()
  /** The state directory the copies' server is given. */
  const state = stateDir(argv, process.env)
  requireEngine(state)
  const earlier = readSessions(dir)
  const held = earlier?.sessions ?? []
  const planned = plannedSessions({ tasks, arms, runs })
  refuseHeld(dir, planned, held)
  if (!agreed) {
    const size =
      `${tasks.length} tasks, ${arms.length} arms, ${runs} runs each, capped at ${turns} turns, ` +
      `${jobs} at once, kept in ${dir}`
    notRun(agreementText({ sessions: planned.length, claude, size, maxCost }))
  }

  /** What broke the run, when something did. */
  let failure
  const scope = runScope()

  try {
    const directoriesOf = new Map(tasks.map((one) => [one.id, [join(PROJECTS, one.project)]]))
    const { plugin, skills, tools, version, copyOf, workspaceUrl } = await openRun(scope, state, directoriesOf)
    const { kept, work } = scope
    const missing = [...new Set(tasks.map((one) => one.skill))].filter((name) => !skills.includes(name))
    if (missing.length > 0) throw new Error(`the package has no skill ${missing.join(", ")}, which a task names`)
    mkdirSync(join(dir, BUILDS_DIR), { recursive: true })
    mkdirSync(join(dir, TRACES_DIR), { recursive: true })

    /** Every session the directory holds: those it held before this call, then this call's. */
    const sessions = [...held]
    let claudeVersion = earlier?.claude
    let spent = 0
    for (const group of groupsOf(arms)) {
      const name = groupName(group)
      if (maxCost !== undefined && spent >= maxCost) {
        progress(notStartedLine(name, spent))
        continue
      }
      const { result, ended } = await runCases(scope, {
        claude,
        copy: copyOf(group),
        key: groupKey(group),
        label: name,
        announce: `${name}: ${tasks.length} tasks, ${tasks.length * runs} sessions`,
        cases: tasks,
        written: { skills, tools: tools.allowed, turns, seconds: SESSION_SECONDS, workspaceUrl },
        evaluated: {
          runs,
          jobs,
          grant: tools.grant,
          model,
          maxCost: maxCost === undefined ? undefined : maxCost - spent,
        },
      })
      const mine = sessionsOfRuns(ended, { batch: tasks, name, arm: group.arm, plugin: plugin.name, skills, dir })
      sessions.push(...mine)
      removeKept(kept.splice(0))
      work.close()
      claudeVersion ??= result.claudeVersion
      spent += result.costUsd ?? 0
      const ranCount = mine.filter((session) => session.ran).length
      progress(ranLine(name, ranCount, mine.length, result))
      writeSessions(dir, {
        measurement: MEASUREMENT,
        claude: claudeVersion,
        plugin: { name: plugin.name, version },
        skills,
        runs,
        turns,
        model: model ?? null,
        jobs,
        tasks: TASKS,
        sessions,
      })
      progress(`wrote ${join(dir, SESSIONS_FILE)}`)
      if (result.partial) break
      if (mine.length > 0 && ranCount === 0) {
        progress(`${name}: no session ran (${mine[0].reason}), so no other group is started`)
        break
      }
    }
    console.log(
      batchText({
        claude: claudeVersion,
        plugin: { name: plugin.name, version },
        skills,
        runs,
        turns,
        tasks: TASKS.filter((one) => sessions.some((session) => session.task === one.id)),
        sessions,
      }),
    )
  } catch (error) {
    failure = error
  } finally {
    scope.close()
  }
  endedBy(failure)
}
