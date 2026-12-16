import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EXIT_FAILED, ROOT, notRun } from "./check-shared.mjs"
import { option } from "./measure-shared.mjs"
import { dollars } from "./measure-skill-print.mjs"
import { keptTraceOf, readTrace, removeKept } from "./measure-skill-trace.mjs"

/** The command that runs the sessions unless `--claude` names another. */
export const DEFAULT_CLAUDE = "claude"
/** How many sessions run at once unless `--jobs` says. */
export const DEFAULT_JOBS = 4
/** The most sessions the command runs at once. */
export const MOST_JOBS = 8
/** The directory of a run that holds the package as it is unpacked. */
export const PACKAGE_DIR = "package"
/** How many bytes of chance the secret of the working directories' server has. */
export const TOKEN_BYTES = 16
/** The flags both skill measurements take: those that take a value, and `--yes`, which says a person agreed. */
export const COMMON_FLAG = Object.freeze({
  runs: "--runs",
  turns: "--turns",
  jobs: "--jobs",
  model: "--model",
  maxCost: "--max-cost",
  claude: "--claude",
  keep: "--keep",
  yes: "--yes",
})

/** The start of the name of the directory made for a run, before the name of the measurement. */
const RUN_DIR_PREFIX = "web-ui-"
/** The built file whose absence says the package is not built. */
const SERVER_FILE = join(ROOT, "dist", "mcp.js")
/** The engine's own record, relative to the state directory. */
const ENGINE_RECORD = join("engine", "engine.json")
/** How long a run that is ended waits for its command to stop, in milliseconds. */
const STOP_WAIT_MS = 10_000
/** How often a run that is ended looks whether its command has stopped, in milliseconds. */
const STOP_POLL_MS = 100

/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
export const progress = (text) => console.error(text)

/** Ends the run before it starts, for a flag that is wrong: says why on standard error and exits with `EXIT_FAILED`. */
export function usage(message) {
  console.error(message)
  process.exit(EXIT_FAILED)
}

/**
 * The whole number the flag gives in `argv`, or `fallback` when the flag is absent. A value that is no whole number
 * from `least` to `most` ends the run with `usage`, which says what the number is (`what`); `most` may be `Infinity`.
 */
export function wholeNumber(argv, flag, fallback, least, most, what) {
  const given = option(argv, flag)
  const value = given === undefined ? fallback : Number(given)
  if (!Number.isInteger(value) || value < least || value > most) {
    usage(`${flag} takes a whole number from ${least}${most === Infinity ? "" : ` to ${most}`}, ${what}`)
  }
  return value
}

/** The cost `--max-cost` gives in `argv`, or nothing when it is absent. A value that is not above 0 ends the run. */
export function costLimit(argv) {
  const given = option(argv, COMMON_FLAG.maxCost)
  const limit = given === undefined ? undefined : Number(given)
  if (limit !== undefined && !(limit > 0)) usage(`${COMMON_FLAG.maxCost} takes a cost in dollars above 0`)
  return limit
}

/** Ends the run as not run when the package is not built. */
export function requireBuild() {
  if (!existsSync(SERVER_FILE)) notRun("dist/mcp.js is missing; run pnpm run build.")
}

/** Ends the run as not run when the engine is not installed in the state directory. */
export function requireEngine(state) {
  if (!existsSync(join(state, ENGINE_RECORD)))
    notRun("the engine is not installed; run: web-ui-tools-cli engine install")
}

/**
 * The text that says a batch is not run without `--yes`: how many `sessions` would run on the account `claude` is
 * signed in to, the `size` of the batch as a phrase, and the `maxCost` when there is one.
 */
export function agreementText({ sessions, claude, size, maxCost }) {
  const limit = maxCost === undefined ? "" : `, up to $${maxCost} at list price`
  return (
    `${sessions} sessions of a model would run on the account ${claude} is signed in to: ${size}${limit}. ` +
    `Pass ${COMMON_FLAG.yes} once the person they are billed to has agreed.`
  )
}

/** Makes the directory for a run of the measurement, in the system's temporary directory, and gives its path. */
export function makeRunDir(measurement) {
  return mkdtempSync(join(tmpdir(), `${RUN_DIR_PREFIX}${measurement}-`))
}

/**
 * The trace of a run the command kept, read, or nothing when the run has no trace or the file is gone. A file that is
 * there and cannot be read throws.
 */
export function traceOf(run) {
  if (run.trace === undefined || !existsSync(run.trace)) return undefined
  return readTrace(readFileSync(run.trace, "utf8"))
}

/**
 * The line of progress for a group that was not started, since the batch has cost `spent` dollars, which is the
 * limit or more.
 */
export const notStartedLine = (name, spent) => `${name}: not started, the batch has cost ${dollars(spent)}`

/**
 * The line of progress for a group whose sessions have ended: how many of its `total` sessions ran, what the group
 * cost at list price (`result.costUsd`, 0 when the command gave none) and why it stopped early
 * (`result.partialReason`), when it did.
 */
export function ranLine(name, ranCount, total, result) {
  const stopped = result.partial ? `, stopped early: ${result.partialReason}` : ""
  return `${name}: ${ranCount} of ${total} sessions ran, ${dollars(result.costUsd ?? 0)} at list price${stopped}`
}

/**
 * Removes what a run made: the directories the command kept its runs in (those of the `kept` traces, and those of the
 * working directories in `work.made`, when there is a `work`) and the run's own directory, when there is one. A kept
 * directory that is not one a run was kept in is said to be left as it is, when it exists.
 */
export function removeRun({ kept, work, runDir }) {
  const started = (work?.made ?? []).map((one) => keptTraceOf(one.directory))
  const { left } = removeKept([...kept, ...started])
  for (const directory of left) if (existsSync(directory)) progress(`left as it is: ${directory}`)
  if (runDir !== undefined) rmSync(runDir, { recursive: true, force: true })
}

/**
 * Stops the command still running, which is a child of this process, and waits for it to end, for as long as
 * `STOP_WAIT_MS`. It blocks: nothing else of the process runs while it waits.
 */
export function stopCalls() {
  const own = String(process.pid)
  try {
    execFileSync("pkill", ["-TERM", "-P", own], { stdio: "ignore" })
  } catch {}
  for (let waited = 0; waited < STOP_WAIT_MS; waited += STOP_POLL_MS) {
    try {
      execFileSync("pgrep", ["-P", own], { stdio: "ignore" })
    } catch {
      return
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)), 0, 0, STOP_POLL_MS)
  }
}
