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
const DEFAULT_RUNS = 5
/** How many turns a session may take unless `--turns` says. */
const DEFAULT_TURNS = 20
/** The model that judges the messages unless `--judge-model` says. */
const DEFAULT_JUDGE_MODEL = "haiku"

/** The flags the measurement takes: those both skill measurements take, and its own. */
export const FLAG = Object.freeze({
  ...COMMON_FLAG,
  judgeModel: "--judge-model",
  task: "--task",
  arm: "--arm",
  plants: "--plants",
})

/**
 * What the flags in `argv` ask for, read against `allTasks`: `runs` of each task in each arm, the `turns` and the
 * `jobs` of the sessions, the `model` of the sessions (or nothing), the `judgeModel`, the `maxCost` (or nothing), the
 * `claude` command, the `keepDirectory` for the traces (or nothing), the `arms` that run, the `tasks` that run, whether
 * only the plants are read (`plantsOnly`), and whether a person agreed to the batch (`agreed`). The flags are checked
 * in that order, and the first that is wrong ends the run with `usage`: a number or a cost out of range, an arm that
 * is none of `ARMS`, and a `--task` text that no task's id holds.
 */
export function flagsOf(argv, allTasks) {
  const runs = wholeNumber(argv, FLAG.runs, DEFAULT_RUNS, 1, Infinity, "how many times each task runs in each arm")
  const turns = wholeNumber(argv, FLAG.turns, DEFAULT_TURNS, 1, Infinity, "how many turns a session may take")
  const jobs = wholeNumber(argv, FLAG.jobs, DEFAULT_JOBS, 1, MOST_JOBS, "how many sessions run at once")
  const model = option(argv, FLAG.model)
  const judgeModel = option(argv, FLAG.judgeModel) ?? DEFAULT_JUDGE_MODEL
  const maxCost = costLimit(argv)
  const claude = option(argv, FLAG.claude) ?? DEFAULT_CLAUDE
  const keepDirectory = option(argv, FLAG.keep)
  const only = option(argv, FLAG.task)
  const askedArm = option(argv, FLAG.arm)
  if (askedArm !== undefined && !ARMS.includes(askedArm)) {
    usage(`unknown ${FLAG.arm}: ${askedArm}; they are ${ARMS.join(", ")}`)
  }
  const arms = askedArm === undefined ? ARMS : [askedArm]
  const tasks = allTasks.filter((one) => only === undefined || one.id.includes(only))
  if (tasks.length === 0) usage(`no task matches ${FLAG.task}`)
  return {
    runs,
    turns,
    jobs,
    model,
    judgeModel,
    maxCost,
    claude,
    keepDirectory,
    arms,
    tasks,
    plantsOnly: argv.includes(FLAG.plants),
    agreed: argv.includes(FLAG.yes),
  }
}
