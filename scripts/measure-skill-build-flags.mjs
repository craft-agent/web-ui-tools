import { isAbsolute, relative, resolve } from "node:path"
import { ROOT } from "./check-shared.mjs"
import { option } from "./measure-shared.mjs"
import { ARMS } from "./measure-skill-follow-session.mjs"
import {
  COMMON_FLAG,
  DEFAULT_CLAUDE,
  DEFAULT_JOBS,
  MOST_JOBS,
  costLimit,
  usage,
  wholeNumber,
} from "./measure-skill-run.mjs"

/** How many times each task runs in each arm unless `--runs` says. */
const DEFAULT_RUNS = 2
/** How many turns a session may take unless `--turns` says. */
const DEFAULT_TURNS = 60
/** The mode a call is in when it names none: the batch of sessions. */
export const MODE_BATCH = "batch"
/** The mode that needs no directory: it reads the tasks' starting projects alone. */
export const MODE_STARTS = "starts"
/** The mode that finds what the page check and the motion probe say of the starts and of the builds. */
export const MODE_FACTS = "facts"
/** The mode that draws the blind pairs. */
export const MODE_PAIRS = "pairs"
/** The mode that serves the pairs to a person who compares them. */
export const MODE_SERVE = "serve"
/** The mode that asks a model which build of each pair better does the request. */
export const MODE_JUDGE = "judge"
/** The mode that prints what the person chose. */
export const MODE_REPORT = "report"
/** The modes a call may name, each by a flag of the same name: at most one. */
export const MODES = [MODE_STARTS, MODE_FACTS, MODE_PAIRS, MODE_SERVE, MODE_JUDGE, MODE_REPORT]
/** The start of the flag that names a mode. */
const MODE_PREFIX = "--"
/** What a path that leaves a directory begins with, written relative to it. */
const PARENT = ".."

/** The flags the measurement takes: those both skill measurements take that it uses, and its own. */
export const FLAG = Object.freeze({
  runs: COMMON_FLAG.runs,
  turns: COMMON_FLAG.turns,
  jobs: COMMON_FLAG.jobs,
  model: COMMON_FLAG.model,
  maxCost: COMMON_FLAG.maxCost,
  claude: COMMON_FLAG.claude,
  yes: COMMON_FLAG.yes,
  task: "--task",
  arm: "--arm",
  dir: "--dir",
  early: "--early",
})

/** The flag that names a mode. */
export const modeFlag = (mode) => `${MODE_PREFIX}${mode}`

/** Whether `path` is the directory `parent` or is inside it. */
function isInside(parent, path) {
  const way = relative(parent, path)
  return way === "" || (!way.startsWith(PARENT) && !isAbsolute(way))
}

/** The mode the flags in `argv` name, or `MODE_BATCH` when none is; two modes end the run with `usage`. */
function modeOf(argv) {
  const named = MODES.filter((mode) => argv.includes(modeFlag(mode)))
  if (named.length > 1) usage(`${named.map(modeFlag).join(" and ")} cannot be given together`)
  return named[0] ?? MODE_BATCH
}

/** The absolute path of the directory `--dir` names, or nothing for the mode that needs none; see `flagsOf`. */
function dirOf(argv, mode) {
  const given = option(argv, FLAG.dir)
  if (mode === MODE_STARTS) return given === undefined ? undefined : resolve(given)
  if (given === undefined) usage(`${FLAG.dir} names the directory everything of a batch is kept in`)
  const dir = resolve(given)
  if (isInside(ROOT, dir)) usage(`${FLAG.dir} must be outside the repository: what sessions left is not its own`)
  return dir
}

/**
 * What the flags in `argv` ask for, read against `allTasks`: the `mode` (one of `MODES` without its dashes, or
 * `MODE_BATCH`), the `dir` everything is kept in (absolute, outside the repository; required by every mode but
 * `MODE_STARTS`), `runs` of each task in each arm, the `turns` and the `jobs` of the sessions, the `model` of the
 * sessions (or nothing), the `maxCost` (or nothing), the `claude` command, the `arms` that run, the `tasks` that run,
 * whether a person agreed to the batch (`agreed`) and whether the report is asked for before every pair has a choice
 * (`early`, which only the report reads). The first flag that is wrong ends the run with `usage`: a number or a cost
 * out of range, an arm that is none of `ARMS`, a `--task` text that no task's id holds, two modes, and a
 * missing or misplaced `--dir`.
 */
export function flagsOf(argv, allTasks) {
  const runs = wholeNumber(argv, FLAG.runs, DEFAULT_RUNS, 1, Infinity, "how many times each task runs in each arm")
  const turns = wholeNumber(argv, FLAG.turns, DEFAULT_TURNS, 1, Infinity, "how many turns a session may take")
  const jobs = wholeNumber(argv, FLAG.jobs, DEFAULT_JOBS, 1, MOST_JOBS, "how many sessions run at once")
  const model = option(argv, FLAG.model)
  const maxCost = costLimit(argv)
  const claude = option(argv, FLAG.claude) ?? DEFAULT_CLAUDE
  const only = option(argv, FLAG.task)
  const askedArm = option(argv, FLAG.arm)
  if (askedArm !== undefined && !ARMS.includes(askedArm)) {
    usage(`unknown ${FLAG.arm}: ${askedArm}; they are ${ARMS.join(", ")}`)
  }
  const arms = askedArm === undefined ? ARMS : [askedArm]
  const tasks = allTasks.filter((one) => only === undefined || one.id.includes(only))
  if (tasks.length === 0) usage(`no task matches ${FLAG.task}`)
  const mode = modeOf(argv)
  const dir = dirOf(argv, mode)
  const agreed = argv.includes(FLAG.yes)
  const early = argv.includes(FLAG.early)
  return { mode, dir, runs, turns, jobs, model, maxCost, claude, arms, tasks, agreed, early }
}
