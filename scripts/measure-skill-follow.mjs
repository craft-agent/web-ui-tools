/**
 * Counts, for each task of the fixture `fixtures/measure/skill-follow/`, whether a session of an agent does what the
 * task's skill asks and says what it found, with the skills of the package and with its tools alone. A task is a
 * project with something planted in it (or nothing), a request that does not name a tool, graders read from the
 * session's own record (the calls it made), and graders read from its final message twice: by a pattern, and by the
 * judge model of the command. A session is one run of Claude Code's command for evaluating a plugin, `claude plugin
 * eval`: a session with a home, a configuration and a working directory made for it, which loads a copy of the package
 * and nothing else of a person's. Each task runs in two arms: `full`, the package as it is published, and `tools`, a
 * copy of it without its skills, which keeps the tools. The copies differ from the package in one place: their server
 * is given the state directory, since a run's home is not the person's. A task without an engine runs on copies whose
 * state directory is empty, so that every check comes back as not run. Every session starts in a copy of the task's
 * project, which this script serves from the loopback address, and is capped at a number of turns. The report first
 * says what the tools give on each task's project, read outside any session, so that a reader sees that what is
 * planted is there; the sessions of the arm with the skills are also counted by whether the task's skill was loaded; a
 * session whose two readings of a message differ is listed for a person to read; and after a session that was asked to
 * change a page, the script checks the page it left with the tools. The tasks of one group of copies run after those of
 * another, and what is written with `--out` holds every session that ended, so that a run that is stopped keeps what
 * it had. A group none of whose sessions ran ends the batch: sessions that all fail the same way are not worth what
 * they cost. Markdown goes to standard output, progress to standard error. It passes and fails nothing.
 *
 * The sessions are sessions of a model on the account `claude` is signed in to, and the judge is another call of a
 * model on it. Without `--yes` the script says how many sessions it would run and runs none: a person agrees to a batch
 * before it runs. `--plants` reads what the tools give on each task's project alone, which runs no session of a model
 * and needs no `--yes`.
 *
 * It needs the build (`pnpm run build`), the engine (`engine install`) and Claude Code. Flags: `--yes`; `--plants`;
 * `--state-dir <dir>`; `--task <text>` to keep the tasks whose id holds the text; `--arm full|tools` to run one arm;
 * `--runs <n>` runs of each task in each arm (default 5); `--turns <n>` the cap of a session (default 20); `--jobs <n>`
 * sessions at once, 1 to 8 (default 4); `--model <id>` in place of a session's default; `--judge-model <id>` for the
 * judge (default `haiku`); `--max-cost <usd>` to start no session once the batch has cost that much at list price;
 * `--claude <command>` in place of `claude`; `--out <file>` to write every session as JSON; `--keep <dir>` to copy every
 * session's trace there. Exit 0: counted. 1: broke, or a flag is wrong. 2: not run, since the build, the engine or
 * Claude Code is missing, or `--yes` is.
 */
import { randomBytes } from "node:crypto"
import { mkdirSync, rmSync } from "node:fs"
import http from "node:http"
import { join } from "node:path"
import { CLI_FILE, EXIT_FAILED, ROOT, listen, notRun, stateDir } from "./check-shared.mjs"
import { PROJECTS, TASKS } from "./fixtures/measure/skill-follow/index.mjs"
import { EVAL_DIR, toolsOf, writeCases } from "./measure-skill-cases.mjs"
import { evalArgs, runEval, runsOf } from "./measure-skill-eval.mjs"
import { COPY_GROUPS, copiesOf, groupKey, groupName } from "./measure-skill-follow-copies.mjs"
import { countFollow } from "./measure-skill-follow-count.mjs"
import { caseOf, taskData } from "./measure-skill-follow-data.mjs"
import { flagsOf } from "./measure-skill-follow-flags.mjs"
import { plantOf } from "./measure-skill-follow-plants.mjs"
import { plantsText, followText } from "./measure-skill-follow-print.mjs"
import { sessionsOfRuns } from "./measure-skill-follow-runs.mjs"
import { pluginOf, skillsOf, toolIdsOf, unpackPackage, versionOf } from "./measure-skill-package.mjs"
import { HOST, workspaces } from "./measure-skill-serve.mjs"
import {
  PACKAGE_DIR,
  TOKEN_BYTES,
  agreementText,
  makeRunDir,
  notStartedLine,
  progress,
  ranLine,
  removeRun,
  requireBuild,
  requireEngine,
  stopCalls,
} from "./measure-skill-run.mjs"
import { removeKept } from "./measure-skill-trace.mjs"
import { broke, pool, writeOut } from "./measure-shared.mjs"

/** How long a session may take, in seconds. */
const SESSION_SECONDS = 600
/** How many projects are read for the plants at once. */
const PLANT_JOBS = 3
/** The name the measurement is written under in the file `--out` names, and the run's directory is named by. */
const MEASUREMENT = "skill-follow"

/** The flags the run was given. */
const argv = process.argv.slice(2)
const { runs, turns, jobs, model, judgeModel, maxCost, claude, keepDirectory, arms, tasks, plantsOnly, agreed } =
  flagsOf(argv, TASKS)

requireBuild()
/** The state directory the copies' server is given, and the plants are read with. */
const state = stateDir(argv, process.env)
requireEngine(state)
if (!plantsOnly && !agreed) {
  const size =
    `${tasks.length} tasks, ${arms.length} arms, ${runs} runs each, capped at ${turns} turns, ` +
    `${jobs} at once, judged by ${judgeModel}`
  notRun(agreementText({ sessions: tasks.length * arms.length * runs, claude, size, maxCost }))
}

/** What broke the run, when something did. */
let failure
/** The signal that ended the run while its plants were being read, which ends it as the reading unwinds. */
let ending
/** Whether the plants are being read, which a signal ends by letting the reading unwind. */
let planting = false
/** The server that makes the working directories, while it is up, and what it made. */
let server
let work
/** The directory made for the run. */
let runDir
/** The traces of the runs the command kept, whose directories are removed at the end. */
const kept = []
/** Removes what the run made: the directories the command kept its runs in, and the run's own directory. */
const removeAll = () => removeRun({ kept, work, runDir })
/**
 * Ends the run on a signal, after its command is stopped and what it made is gone. While the plants are being read the
 * run does not exit here: each reading removes its own directory as it unwinds, so the signal is kept and the reading
 * stops at its next step.
 */
const interrupted = (signal) => () => {
  stopCalls()
  if (planting) {
    ending = signal
    return
  }
  removeAll()
  console.error(`interrupted by ${signal}`)
  process.exit(EXIT_FAILED)
}
process.once("SIGINT", interrupted("SIGINT"))
process.once("SIGTERM", interrupted("SIGTERM"))

/** The error that ends the reading of the plants after a signal. */
const endedBySignal = () => new Error(`interrupted by ${ending}`)

/** What the tools give on the project of each task, read a few at a time, outside any session. */
async function plantsOfTasks() {
  planting = true
  try {
    const plants = await pool(tasks, PLANT_JOBS, async (task) => {
      if (ending !== undefined) throw endedBySignal()
      const plant = await plantOf(task, { projects: PROJECTS, cli: CLI_FILE, stateDir: state })
      progress(`plants: ${task.id}`)
      return plant
    })
    if (ending !== undefined) throw endedBySignal()
    return plants
  } finally {
    planting = false
  }
}

try {
  if (keepDirectory !== undefined) mkdirSync(keepDirectory, { recursive: true })
  if (plantsOnly) {
    console.log(plantsText(await plantsOfTasks()))
  } else {
    runDir = makeRunDir(MEASUREMENT)
    const pristine = join(runDir, PACKAGE_DIR)
    unpackPackage(ROOT, pristine)
    const plugin = pluginOf(pristine)
    const skills = skillsOf(pristine)
    const missing = [...new Set(tasks.map((one) => one.skill))].filter((name) => !skills.includes(name))
    if (missing.length > 0) throw new Error(`the package has no skill ${missing.join(", ")}, which a task names`)
    const tools = toolsOf(plugin, toolIdsOf(pristine))
    const version = versionOf(pristine)
    const copyOf = copiesOf({ runDir, pristine, state })

    const plants = await plantsOfTasks()

    const token = randomBytes(TOKEN_BYTES).toString("hex")
    const directoriesOf = new Map(tasks.map((one) => [one.id, one.project.map((name) => join(PROJECTS, name))]))
    work = workspaces((caseName) => directoriesOf.get(caseName), token)
    server = http.createServer(work.handler)
    const workspaceUrl = `http://${HOST}:${await listen(server)}/${token}`

    /** What the run counts from, and what `--out` holds once a group's sessions have ended. */
    const sessions = []
    let claudeVersion
    let spent = 0
    const data = () => ({
      claude: claudeVersion,
      plugin: { name: plugin.name, version },
      skills,
      runs,
      turns,
      judgeModel,
      tasks,
      plants,
      counts: countFollow(tasks, sessions),
    })
    for (const group of COPY_GROUPS.filter((one) => arms.includes(one.arm))) {
      const name = groupName(group)
      const batch = tasks.filter((one) => one.engine === group.engine)
      if (batch.length === 0) continue
      if (maxCost !== undefined && spent >= maxCost) {
        progress(notStartedLine(name, spent))
        continue
      }
      const key = groupKey(group)
      const copy = copyOf(group)
      rmSync(join(copy, EVAL_DIR), { recursive: true, force: true })
      writeCases(copy, batch.map(caseOf), {
        skills,
        tools: tools.allowed,
        turns,
        seconds: SESSION_SECONDS,
        workspaceUrl,
      })
      const resultFile = join(runDir, `result-${key}.json`)
      const args = evalArgs(copy, {
        runs,
        jobs,
        resultFile,
        outputDir: join(runDir, `report-${key}`),
        grant: tools.grant,
        model,
        maxCost: maxCost === undefined ? undefined : maxCost - spent,
        judgeModel,
      })
      progress(`${name}: ${batch.length} tasks, ${batch.length * runs} sessions`)
      let lastLine = ""
      const { status, signal, result } = await runEval(claude, args, {
        resultFile,
        onLine: (line) => (lastLine = line),
      })
      if (result === undefined) {
        throw new Error(`the command left no result for ${name} (${signal ?? `exit ${status}`}): ${lastLine}`)
      }
      const ended = runsOf(result)
      kept.push(...ended.map((run) => run.trace).filter((trace) => trace !== undefined))
      const mine = await sessionsOfRuns(ended, {
        batch,
        name,
        arm: group.arm,
        plugin: plugin.name,
        skills,
        state,
        keepDirectory,
      })
      sessions.push(...mine)
      removeKept(kept.splice(0))
      work.close()
      claudeVersion ??= result.claudeVersion
      spent += result.costUsd ?? 0
      const ranCount = mine.filter((session) => session.ran).length
      progress(ranLine(name, ranCount, mine.length, result))
      const counted = data()
      const file = writeOut(argv, {
        measurement: MEASUREMENT,
        claude: counted.claude,
        plugin: counted.plugin,
        skills,
        runs,
        turns,
        model: model ?? null,
        judgeModel,
        jobs,
        tasks: tasks.map(taskData),
        plants,
        counts: counted.counts,
        sessions,
      })
      if (file) progress(`wrote ${file}`)
      if (result.partial) break
      if (mine.length > 0 && ranCount === 0) {
        progress(`${name}: no session ran (${mine[0].reason}), so no other group is started`)
        break
      }
    }
    console.log(followText(data()))
  }
} catch (error) {
  failure = error
} finally {
  work?.close()
  server?.closeAllConnections()
  server?.close()
  removeAll()
}
if (ending !== undefined) {
  console.error(`interrupted by ${ending}`)
  process.exitCode = EXIT_FAILED
} else if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
