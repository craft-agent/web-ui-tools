import { existsSync } from "node:fs"
import { join } from "node:path"
import { notRun, stateDir } from "./check-shared.mjs"
import { PROJECTS } from "./fixtures/measure/skill-build/index.mjs"
import { firstLine } from "./measure-shared.mjs"
import { openBrowser } from "./measure-load.mjs"
import { writeKept } from "./measure-skill-build-collect.mjs"
import {
  JUDGE_DIR,
  JUDGE_FILE,
  ORDERS,
  basisOf,
  caseId,
  choiceOf,
  prepareCases,
  sideOf,
} from "./measure-skill-build-judge.mjs"
import { judgeText } from "./measure-skill-build-print.mjs"
import { requirePairs, requireSessions } from "./measure-skill-build-require.mjs"
import { ENGINE_DIR, endedBy, openRun, runCases, runScope } from "./measure-skill-build-run.mjs"
import { shotsOf } from "./measure-skill-build-shots.mjs"
import { TOOL } from "./measure-skill-cases.mjs"
import { END_FAILED, endOf } from "./measure-skill-eval.mjs"
import { COPY_GROUPS, groupKey } from "./measure-skill-follow-copies.mjs"
import { ARM_TOOLS } from "./measure-skill-follow-session.mjs"
import { NO_TRACE } from "./measure-skill-load-session.mjs"
import { agreementText, progress, ranLine, requireBuild, requireEngine, traceOf, usage } from "./measure-skill-run.mjs"
import { removeKept } from "./measure-skill-trace.mjs"

/**
 * How many turns a judge's session may take: it reads pictures or files and answers. A case holds up to eighteen
 * pictures, and a trial judge took fifteen turns over fifteen of them.
 */
const JUDGE_TURNS = 30
/** How long a judge's session may take, in seconds. */
const JUDGE_SECONDS = 600
/** The tools a judge is given: it reads what a case holds and nothing else, and no tool of the package. */
const JUDGE_TOOLS = [TOOL.read, TOOL.glob]
/** The group of copies the judge runs on: the package without its skills, so that none speaks into a reading. */
const JUDGE_GROUP = COPY_GROUPS.find((group) => group.arm === ARM_TOOLS && group.engine)
/** The key of the judge's copy and of its files in the run's directory. */
const JUDGE_KEY = groupKey(JUDGE_GROUP)
/** Why a case of the judge has no reading: the command gave no run of it. */
const NO_RUN = "the command gave no run of the case"

/**
 * What one run of a judge's case gave, as the reading of its pair in that order: `{ order, basis, ran, ... }`. A run
 * that ended in failure, or kept no trace, did not run and has a `reason`. One that ran has `choice` (`sideOf` the line
 * of the final message, or `null` when it has none), `said`, `turns` and `cost`.
 */
function readingOf(run, trace, { order, basis }) {
  const reading = { order, basis }
  const ended = endOf(run.error)
  if (ended === END_FAILED) return { ...reading, ran: false, reason: `${END_FAILED}: ${firstLine(run.error)}` }
  if (trace === undefined) return { ...reading, ran: false, reason: NO_TRACE }
  const choice = sideOf(choiceOf(trace.said), order) ?? null
  return { ...reading, ran: true, choice, said: trace.said, turns: run.turns, cost: run.cost }
}

/** The readings of each pair, `{ [pair]: [reading] }`, one for each of `ORDERS`: from a run of its case, or why none. */
function readingsOf(blind, { cases, left, runs }) {
  const found = (id) => runs.find(({ run }) => run.case === id)
  const readings = {}
  for (const pair of blind.pairs) {
    readings[pair.id] = ORDERS.map((order) => {
      const id = caseId(pair.id, order)
      const base = { order, basis: basisOf(pair.kind) }
      const made = cases.find((one) => one.id === id)
      if (made === undefined) return { ...base, ran: false, reason: left.find((one) => one.id === id)?.why }
      const own = found(id)
      return own === undefined ? { ...base, ran: false, reason: NO_RUN } : readingOf(own.run, own.trace, base)
    })
  }
  return readings
}

/** `--judge`: sessions of a model say which build of each pair better does the request; written to `judge.json`. */
export async function runJudge(flags, argv) {
  const { dir, jobs, model, maxCost, claude, agreed } = flags
  const held = requireSessions(dir)
  const { blind, key } = requirePairs(dir)
  if (existsSync(join(dir, JUDGE_FILE))) usage(`${JUDGE_FILE} is already in ${dir}; to judge again, remove it from it`)
  requireBuild()
  const state = stateDir(argv, process.env)
  requireEngine(state)
  if (!agreed) {
    const size =
      `${blind.pairs.length} pairs, each in both orders, capped at ${JUDGE_TURNS} turns, ` +
      `${jobs} at once, kept in ${join(dir, JUDGE_DIR)}`
    notRun(agreementText({ sessions: blind.pairs.length * ORDERS.length, claude, size, maxCost }))
  }

  /** What broke the run, when something did. */
  let failure
  const scope = runScope()
  try {
    const opened = await openBrowser(join(state, ENGINE_DIR))
    let prepared
    try {
      const shots = (directory, page, out) => shotsOf(opened.browser, directory, page, out)
      prepared = await prepareCases({ dir, projects: PROJECTS, tasks: held.tasks, blind, key, shots })
    } finally {
      await opened.browser.close()
    }
    const { cases, left } = prepared
    const directoriesOf = new Map(cases.map((one) => [one.id, [one.directory]]))
    const { skills, copyOf, workspaceUrl } = await openRun(scope, state, directoriesOf)
    const runs = []
    let cost = 0
    let seconds = 0
    if (cases.length > 0) {
      const { result, ended } = await runCases(scope, {
        claude,
        copy: copyOf(JUDGE_GROUP),
        key: JUDGE_KEY,
        label: "the judge",
        announce: `judge: ${cases.length} sessions`,
        cases,
        written: { skills, tools: JUDGE_TOOLS, turns: JUDGE_TURNS, seconds: JUDGE_SECONDS, workspaceUrl },
        evaluated: { runs: 1, jobs, grant: JUDGE_TOOLS, model, maxCost },
      })
      runs.push(...ended.map((run) => ({ run, trace: traceOf(run) })))
      removeKept(scope.kept.splice(0))
      cost = result.costUsd ?? 0
      seconds = result.durationSeconds ?? 0
      progress(ranLine("judge", runs.filter(({ run }) => endOf(run.error) !== END_FAILED).length, cases.length, result))
    }
    const readings = readingsOf(blind, { cases, left, runs })
    writeKept(dir, JUDGE_FILE, readings)
    progress(`wrote ${join(dir, JUDGE_FILE)}`)
    console.log(judgeText({ readings: Object.values(readings).flat(), left, cost, seconds }))
  } catch (error) {
    failure = error
  } finally {
    scope.close()
  }
  endedBy(failure)
}
