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
import { randomBytes } from "node:crypto"
import { copyFileSync, mkdirSync, rmSync } from "node:fs"
import http from "node:http"
import { join } from "node:path"
import { EXIT_FAILED, ROOT, listen, notRun, stateDir } from "./check-shared.mjs"
import { PROJECT, REQUESTS } from "./fixtures/measure/skill-load/index.mjs"
import { EVAL_DIR, toolsOf, writeCases } from "./measure-skill-cases.mjs"
import { evalArgs, runEval, runsOf } from "./measure-skill-eval.mjs"
import { NEEDS_NONE, countLoads } from "./measure-skill-load-count.mjs"
import { reportText } from "./measure-skill-load-print.mjs"
import { sessionOf } from "./measure-skill-load-session.mjs"
import { giveStateDir, pluginOf, skillsOf, toolIdsOf, unpackPackage, versionOf } from "./measure-skill-package.mjs"
import { HOST, workspaces } from "./measure-skill-serve.mjs"
import {
  COMMON_FLAG,
  DEFAULT_CLAUDE,
  DEFAULT_JOBS,
  MOST_JOBS,
  PACKAGE_DIR,
  TOKEN_BYTES,
  agreementText,
  costLimit,
  makeRunDir,
  notStartedLine,
  progress,
  ranLine,
  removeRun,
  requireBuild,
  requireEngine,
  stopCalls,
  traceOf,
  usage,
  wholeNumber,
} from "./measure-skill-run.mjs"
import { removeKept } from "./measure-skill-trace.mjs"
import { broke, option, writeOut } from "./measure-shared.mjs"

/** How many times each request runs unless `--runs` says. */
const DEFAULT_RUNS = 3
/** How many turns a session may take unless `--turns` says. */
const DEFAULT_TURNS = 3
/** How long a session may take, in seconds. */
const SESSION_SECONDS = 300
/** The name the measurement is written under in the file `--out` names, and the run's directory is named by. */
const MEASUREMENT = "skill-load"
/** The flags that take a value, and the flag that says a person agreed to the batch. */
const FLAG = Object.freeze({
  ...COMMON_FLAG,
  skill: "--skill",
  request: "--request",
})

/** The flags the run was given. */
const argv = process.argv.slice(2)

/** How many times each request runs. */
const runs = wholeNumber(argv, FLAG.runs, DEFAULT_RUNS, 1, Infinity, "how many times each request runs")
/** How many turns a session may take. */
const turns = wholeNumber(argv, FLAG.turns, DEFAULT_TURNS, 1, Infinity, "how many turns a session may take")
/** How many sessions run at once. */
const jobs = wholeNumber(argv, FLAG.jobs, DEFAULT_JOBS, 1, MOST_JOBS, "how many sessions run at once")
/** The model of the sessions, or none for a session's default. */
const model = option(argv, FLAG.model)
/** The cost at list price after which no session starts, or none. */
const maxCost = costLimit(argv)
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

requireBuild()
/** The state directory the copy's server is given. */
const state = stateDir(argv, process.env)
requireEngine(state)
if (!argv.includes(FLAG.yes)) {
  const size = `${requests.length} requests, ${runs} runs each, capped at ${turns} turns, ${jobs} at once`
  notRun(agreementText({ sessions: requests.length * runs, claude, size, maxCost }))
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
const removeAll = () => removeRun({ kept, work, runDir })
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
  runDir = makeRunDir(MEASUREMENT)
  const copy = join(runDir, PACKAGE_DIR)
  unpackPackage(ROOT, copy)
  giveStateDir(copy, state)
  const plugin = pluginOf(copy)
  const skills = skillsOf(copy)
  const missing = [...new Set(requests.flatMap((one) => [one.skill, one.needs]))].filter(
    (name) => name !== undefined && name !== NEEDS_NONE && !skills.includes(name),
  )
  if (missing.length > 0) throw new Error(`the package has no skill ${missing.join(", ")}, which a request names`)
  const tools = toolsOf(plugin, toolIdsOf(copy))
  const version = versionOf(copy)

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
      progress(notStartedLine(skill, spent))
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
      const trace = traceOf(run)
      sessions.push(sessionOf(run, trace, { plugin: plugin.name, skills }))
      if (trace !== undefined && keepDirectory !== undefined) {
        copyFileSync(run.trace, join(keepDirectory, `${run.case}-${run.index + 1}.jsonl`))
      }
    }
    removeKept(kept.splice(0))
    work.close()
    claudeVersion ??= result.claudeVersion
    spent += result.costUsd ?? 0
    const mine = sessions.filter((session) => batch.some((one) => one.id === session.request))
    const ranCount = mine.filter((session) => session.ran).length
    progress(ranLine(skill, ranCount, mine.length, result))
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
