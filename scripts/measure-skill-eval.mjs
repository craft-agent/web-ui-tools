import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"

/** The fixed words of the command that runs a copy's cases, up to the copy's path. */
const EVAL_HEAD = ["plugin", "eval"]
/** The flags that give no ablation, and come right after the copy's path. */
const EVAL_NO_ABLATION = ["--ablation", "none"]
/** The flags that take no value and the flags whose value is fixed: no mocks, no score to fail a run by. */
const EVAL_FIXED = ["--mocks", "off", "--scaffold", "--trust-plugin", "--no-publish", "--keep-temp", "--threshold", "0"]
/** The flags that take a value the caller gives; the last takes every word after it, so it comes last. */
const FLAG = Object.freeze({
  runs: "--runs",
  jobs: "--concurrency",
  outputDir: "--output-dir",
  json: "--json",
  model: "--model",
  maxCost: "--max-cost-usd",
  judgeModel: "--judge-model",
  allowTools: "--allow-tools",
})
/** The error code of a command that is not found. */
export const NOT_FOUND_CODE = "ENOENT"
/** The part of the error text of a run that ended at its cap of turns. */
const CAP_TEXT = "Reached maximum number of turns"
/** How a run ended: by finishing. */
export const END_DONE = "done"
/** How a run ended: at its cap of turns. */
export const END_CAP = "cap"
/** How a run ended: in any other way, which leaves it not run. */
export const END_FAILED = "failed"
/** The text that ends a line. */
export const LINE_BREAK = /\r?\n/
/** How the command's streams are wired: nothing in, nothing out and its errors kept. */
const COMMAND_STDIO = ["ignore", "ignore", "pipe"]

/**
 * The arguments of the command that runs a copy's cases. `runs` and `jobs` are how many times each case runs and how
 * many runs go at once; the result goes to `resultFile` and the reports to `outputDir`; `grant` is the list of tools
 * the sessions are granted, which comes last since the flag that takes it takes every word after it. `model` and
 * `maxCost` and `judgeModel` (the model that votes on the judged graders) add their flags only when they are given.
 */
export function evalArgs(copy, { runs, jobs, resultFile, outputDir, grant, model, maxCost, judgeModel }) {
  return [
    ...EVAL_HEAD,
    copy,
    ...EVAL_NO_ABLATION,
    FLAG.runs,
    String(runs),
    FLAG.jobs,
    String(jobs),
    ...EVAL_FIXED,
    FLAG.outputDir,
    outputDir,
    FLAG.json,
    resultFile,
    ...(model === undefined ? [] : [FLAG.model, model]),
    ...(maxCost === undefined ? [] : [FLAG.maxCost, String(maxCost)]),
    ...(judgeModel === undefined ? [] : [FLAG.judgeModel, judgeModel]),
    FLAG.allowTools,
    ...grant,
  ]
}

/** The parsed JSON of a file, or nothing when the file is missing or is no JSON. */
export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return undefined
  }
}

/**
 * Runs the command and gives what it left, as a promise of `{ status, signal, result }`: the exit code (`null` when a
 * signal ended it, which `signal` names) and the parsed JSON of `resultFile`, or nothing when it is missing or is no
 * JSON. Each line the command writes to standard error goes to `onLine`. A command that is not on the path rejects
 * with an error that has `notRun`.
 */
export function runEval(command, args, { env = process.env, resultFile, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: COMMAND_STDIO, env })
    let pending = ""
    child.stderr.setEncoding("utf8")
    child.stderr.on("data", (chunk) => {
      const lines = (pending + chunk).split(LINE_BREAK)
      pending = lines.pop()
      if (onLine !== undefined) for (const line of lines) onLine(line)
    })
    child.on("error", (error) => {
      reject(
        error.code === NOT_FOUND_CODE ? Object.assign(new Error(`${command} is not on PATH`), { notRun: true }) : error,
      )
    })
    child.on("close", (status, signal) => {
      if (pending !== "" && onLine !== undefined) onLine(pending)
      resolve({ status, signal, result: resultFile === undefined ? undefined : readJson(resultFile) })
    })
  })
}

/** The votes of a run's judged graders: the `judgeVotes` of each grader that has them as an array, by grader name. */
const votesOf = (run) =>
  Object.fromEntries(
    (run.graders ?? [])
      .filter((grader) => Array.isArray(grader.judgeVotes))
      .map((grader) => [grader.name, grader.judgeVotes]),
  )

/**
 * The runs of a result: one object for each run of each case, in the result's order. A run's `votes` maps the name of
 * each judged grader to its `judgeVotes`, one boolean for each vote; graders without them are left out.
 */
export function runsOf(result) {
  return (result?.cases ?? []).flatMap((entry) =>
    Object.values(entry.arms ?? {})
      .flat()
      .map((run, index) => ({
        case: entry.name,
        index,
        error: run.error ?? null,
        turns: run.turns,
        cost: run.costUsd,
        judgeCost: run.judgeCostUsd,
        seconds: run.durationSeconds,
        graders: Object.fromEntries((run.graders ?? []).map((grader) => [grader.name, grader.passed])),
        votes: votesOf(run),
        trace: run.tracePath,
      })),
  )
}

/** How a run ended: `done` with no error, `cap` at its cap of turns, `failed` with any other error. */
export function endOf(error) {
  if (error === null || error === undefined) return END_DONE
  return String(error).includes(CAP_TEXT) ? END_CAP : END_FAILED
}
