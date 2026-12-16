/**
 * Counts how often a session of an agent loads each skill of the package for a request the skill is for, and for a
 * request that only resembles one. The requests and the skill each is for or resembles are the fixture
 * `fixtures/measure/skill-load/`, written before a session ran. A session is one run of Claude Code's command for
 * evaluating a plugin, `claude plugin eval`: a session with a home, a configuration and a working directory made for
 * it, which loads a copy of the package as it is published and nothing else of a person's. The copy differs from the
 * package in one place: its server is given the state directory, since a run's home is not the person's. Every
 * session starts in a copy of the fixture's project, which this script serves from the loopback address, and is
 * capped at a few turns: what is counted is whether a skill is loaded, not what the session does with it. Which
 * skills were loaded is read from the session's own record, the calls of the `Skill` tool, by a grader of the command
 * and from the run's trace; a session whose two readings differ is not run. The requests of one skill run after
 * those of another, and what is written with `--out` holds every session that ended, so that a run that is stopped
 * keeps what it had. A skill none of whose sessions ran ends the batch: sessions that all fail the same way are not
 * worth what they cost. Markdown goes to standard output, progress to standard error. It passes and fails nothing.
 *
 * The sessions are sessions of a model on the account `claude` is signed in to. Without `--yes` the script says how
 * many sessions it would run and runs none: a person agrees to a batch before it runs.
 *
 * It needs the build (`pnpm run build`), the engine (`engine install`) and Claude Code. Flags: `--yes`;
 * `--state-dir <dir>`; `--skill <name>[,<name>…]` for the requests of those skills; `--request <text>` to keep the
 * requests whose id holds the text; `--runs <n>` runs of each request (default 3); `--turns <n>` the cap of a session
 * (default 3); `--jobs <n>` sessions at once, 1 to 8 (default 4); `--model <id>` in place of a session's default;
 * `--max-cost <usd>` to start no session once the batch has cost that much at list price; `--claude <command>` in
 * place of `claude`; `--out <file>` to write every session as JSON; `--keep <dir>` to copy every session's trace
 * there. Exit 0: counted. 1: broke, or a flag is wrong. 2: not run, since the build, the engine or Claude Code is
 * missing, or `--yes` is.
 */
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EXIT_FAILED, ROOT, listen, notRun, stateDir } from "./check-shared.mjs"
import { PROJECT, REQUESTS } from "./fixtures/measure/skill-load/index.mjs"
import { EVAL_DIR, toolsOf, writeCases } from "./measure-skill-cases.mjs"
import { evalArgs, runEval, runsOf } from "./measure-skill-eval.mjs"
import { NEEDS_NONE, countLoads } from "./measure-skill-load-count.mjs"
import { COST_DIGITS, reportText } from "./measure-skill-load-print.mjs"
import { sessionOf } from "./measure-skill-load-session.mjs"
import { giveStateDir, pluginOf, skillsOf, toolIdsOf, unpackPackage } from "./measure-skill-package.mjs"
import { HOST, workspaces } from "./measure-skill-serve.mjs"
import { keptTraceOf, readTrace, removeKept } from "./measure-skill-trace.mjs"
import { broke, option, writeOut } from "./measure-shared.mjs"

/** How many times each request runs unless `--runs` says. */
const DEFAULT_RUNS = 3
/** How many turns a session may take unless `--turns` says. */
const DEFAULT_TURNS = 3
/** How many sessions run at once unless `--jobs` says, and the most the command runs at once. */
const DEFAULT_JOBS = 4
const MOST_JOBS = 8
/** How long a session may take, in seconds. */
const SESSION_SECONDS = 300
/** The command that runs the sessions unless `--claude` names another. */
const DEFAULT_CLAUDE = "claude"
/** The start of the name of the directory made for the run. */
const RUN_DIR_PREFIX = "web-ui-skill-load-"
/** The directory of the run that holds the copy of the package. */
const COPY_DIR = "package"
/** How many bytes of chance the secret of the working directories' server has. */
const TOKEN_BYTES = 16
/** How long a run that is ended waits for its command to stop, in milliseconds. */
const STOP_WAIT_MS = 10_000
/** How often a run that is ended looks whether its command has stopped, in milliseconds. */
const STOP_POLL_MS = 100
/** The built file whose absence says the package is not built. */
const SERVER_FILE = join(ROOT, "dist", "mcp.js")
/** The engine's own record, relative to the state directory. */
const ENGINE_RECORD = join("engine", "engine.json")
/** The name the measurement is written under in the file `--out` names. */
const MEASUREMENT = "skill-load"
/** The flags that take a value, and the flag that says a person agreed to the batch. */
const FLAG = Object.freeze({
  runs: "--runs",
  turns: "--turns",
  jobs: "--jobs",
  model: "--model",
  maxCost: "--max-cost",
  claude: "--claude",
  keep: "--keep",
  skill: "--skill",
  request: "--request",
  yes: "--yes",
})

/** The flags the run was given. */
const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)
/** Ends the run before it starts, for a flag that is wrong. */
function usage(message) {
  console.error(message)
  process.exit(EXIT_FAILED)
}
/** The whole number a flag gives, or `usage` when it is not one from `least` to `most`. */
function count(flag, fallback, least, most, what) {
  const given = option(argv, flag)
  const value = given === undefined ? fallback : Number(given)
  if (!Number.isInteger(value) || value < least || value > most) {
    usage(`${flag} takes a whole number from ${least}${most === Infinity ? "" : ` to ${most}`}, ${what}`)
  }
  return value
}

/** How many times each request runs. */
const runs = count(FLAG.runs, DEFAULT_RUNS, 1, Infinity, "how many times each request runs")
/** How many turns a session may take. */
const turns = count(FLAG.turns, DEFAULT_TURNS, 1, Infinity, "how many turns a session may take")
/** How many sessions run at once. */
const jobs = count(FLAG.jobs, DEFAULT_JOBS, 1, MOST_JOBS, "how many sessions run at once")
/** The model of the sessions, or none for a session's default. */
const model = option(argv, FLAG.model)
/** The cost at list price after which no session starts, or none. */
const maxCost = option(argv, FLAG.maxCost) === undefined ? undefined : Number(option(argv, FLAG.maxCost))
if (maxCost !== undefined && !(maxCost > 0)) usage(`${FLAG.maxCost} takes a cost in dollars above 0`)
/** The command that runs the sessions. */
const claude = option(argv, FLAG.claude) ?? DEFAULT_CLAUDE
/** The directory the traces are copied to, or none. */
const keepDirectory = option(argv, FLAG.keep)
/** The skills whose requests run, or none for all. */
const askedSkills = option(argv, FLAG.skill)?.split(",")
/** The text a request's id must hold to be kept, or none. */
const only = option(argv, FLAG.request)
/** The requests that run. */
const requests = REQUESTS.filter(
  (one) =>
    (askedSkills === undefined || askedSkills.includes(one.skill)) && (only === undefined || one.id.includes(only)),
)
/** The skills that have a request that runs, in the requests' order. */
const chosen = [...new Set(requests.map((one) => one.skill))]
/** The skills the fixture has requests for, in the requests' order. */
const knownSkills = [...new Set(REQUESTS.map((one) => one.skill))]
/** The skills asked for that the fixture has no request for. */
const unknown = (askedSkills ?? []).filter((skill) => !knownSkills.includes(skill))
if (unknown.length > 0) {
  usage(`unknown ${FLAG.skill}: ${unknown.join(", ")}; they are ${knownSkills.join(", ")}`)
}
if (requests.length === 0) usage(`no request matches ${FLAG.skill} and ${FLAG.request}`)

if (!existsSync(SERVER_FILE)) notRun("dist/mcp.js is missing; run pnpm run build.")
/** The state directory the copy's server is given. */
const state = stateDir(argv, process.env)
if (!existsSync(join(state, ENGINE_RECORD))) notRun("the engine is not installed; run: web-ui-tools-cli engine install")
if (!argv.includes(FLAG.yes)) {
  const size = `${requests.length} requests, ${runs} runs each, capped at ${turns} turns, ${jobs} at once`
  const limit = maxCost === undefined ? "" : `, up to $${maxCost} at list price`
  notRun(
    `${requests.length * runs} sessions of a model would run on the account ${claude} is signed in to: ${size}${limit}. ` +
      `Pass ${FLAG.yes} once the person they are billed to has agreed.`,
  )
}

/** What broke the run, when something did. */
let failure
/** The server that makes the working directories, while it is up, and what it made. */
let server
let work
/** The directory made for the run. */
let runDir
/** The traces of the runs the command kept, whose directories are removed at the end. */
const kept = []
/** Removes what the run made: the directories the command kept its runs in, and the run's own directory. */
function removeAll() {
  const started = (work?.made ?? []).map((one) => keptTraceOf(one.directory))
  const { left } = removeKept([...kept, ...started])
  for (const directory of left) if (existsSync(directory)) progress(`left as it is: ${directory}`)
  if (runDir !== undefined) rmSync(runDir, { recursive: true, force: true })
}
/** Stops the command still running, which is a child of this process, and waits for it to end. */
function stopCalls() {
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
/** Ends the run on a signal, after its command is stopped and what it made is gone. */
const interrupted = (signal) => () => {
  stopCalls()
  removeAll()
  console.error(`interrupted by ${signal}`)
  process.exit(EXIT_FAILED)
}
process.once("SIGINT", interrupted("SIGINT"))
process.once("SIGTERM", interrupted("SIGTERM"))

try {
  if (keepDirectory !== undefined) mkdirSync(keepDirectory, { recursive: true })
  runDir = mkdtempSync(join(tmpdir(), RUN_DIR_PREFIX))
  const copy = join(runDir, COPY_DIR)
  unpackPackage(ROOT, copy)
  giveStateDir(copy, state)
  const plugin = pluginOf(copy)
  const skills = skillsOf(copy)
  const missing = [...new Set(requests.flatMap((one) => [one.skill, one.needs]))].filter(
    (name) => name !== undefined && name !== NEEDS_NONE && !skills.includes(name),
  )
  if (missing.length > 0) throw new Error(`the package has no skill ${missing.join(", ")}, which a request names`)
  const tools = toolsOf(plugin, toolIdsOf(copy))
  const version = JSON.parse(readFileSync(join(copy, "package.json"), "utf8")).version

  const token = randomBytes(TOKEN_BYTES).toString("hex")
  work = workspaces(PROJECT, token)
  server = http.createServer(work.handler)
  const workspaceUrl = `http://${HOST}:${await listen(server)}/${token}`

  /** What the run counts from, and what `--out` holds once a skill's sessions have ended. */
  const sessions = []
  let claudeVersion
  let spent = 0
  const data = () => ({
    claude: claudeVersion,
    plugin: { name: plugin.name, version },
    skills,
    runs,
    turns,
    counts: countLoads(requests, sessions, skills),
  })
  for (const skill of chosen) {
    if (maxCost !== undefined && spent >= maxCost) {
      progress(`${skill}: not started, the batch has cost $${spent.toFixed(COST_DIGITS)}`)
      continue
    }
    const batch = requests.filter((one) => one.skill === skill)
    rmSync(join(copy, EVAL_DIR), { recursive: true, force: true })
    writeCases(copy, batch, { skills, tools: tools.allowed, turns, seconds: SESSION_SECONDS, workspaceUrl })
    const resultFile = join(runDir, `result-${skill}.json`)
    const args = evalArgs(copy, {
      runs,
      jobs,
      resultFile,
      outputDir: join(runDir, `report-${skill}`),
      grant: tools.grant,
      model,
      maxCost: maxCost === undefined ? undefined : maxCost - spent,
    })
    progress(`${skill}: ${batch.length} requests, ${batch.length * runs} sessions`)
    let lastLine = ""
    const { status, signal, result } = await runEval(claude, args, { resultFile, onLine: (line) => (lastLine = line) })
    if (result === undefined) {
      throw new Error(`the command left no result for ${skill} (${signal ?? `exit ${status}`}): ${lastLine}`)
    }
    const ended = runsOf(result)
    kept.push(...ended.map((run) => run.trace).filter((trace) => trace !== undefined))
    for (const run of ended) {
      const there = run.trace !== undefined && existsSync(run.trace)
      const trace = there ? readTrace(readFileSync(run.trace, "utf8")) : undefined
      sessions.push(sessionOf(run, trace, { plugin: plugin.name, skills }))
      if (there && keepDirectory !== undefined) {
        copyFileSync(run.trace, join(keepDirectory, `${run.case}-${run.index + 1}.jsonl`))
      }
    }
    removeKept(kept.splice(0))
    work.close()
    claudeVersion ??= result.claudeVersion
    spent += result.costUsd ?? 0
    const mine = sessions.filter((session) => batch.some((one) => one.id === session.request))
    const ranCount = mine.filter((session) => session.ran).length
    const batchCost = (result.costUsd ?? 0).toFixed(COST_DIGITS)
    const stopped = result.partial ? `, stopped early: ${result.partialReason}` : ""
    progress(`${skill}: ${ranCount} of ${mine.length} sessions ran, $${batchCost} at list price${stopped}`)
    const file = writeOut(argv, { measurement: MEASUREMENT, ...data(), model, jobs, requests, sessions })
    if (file) progress(`wrote ${file}`)
    if (result.partial) break
    if (mine.length > 0 && ranCount === 0) {
      progress(`${skill}: no session ran (${mine[0].reason}), so no other skill is started`)
      break
    }
  }
  console.log(reportText(data()))
} catch (error) {
  failure = error
} finally {
  work?.close()
  server?.closeAllConnections()
  server?.close()
  removeAll()
}
if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
