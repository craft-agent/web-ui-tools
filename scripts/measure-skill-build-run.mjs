import { randomBytes } from "node:crypto"
import { rmSync } from "node:fs"
import http from "node:http"
import { join } from "node:path"
import { EXIT_FAILED, ROOT, listen, notRun } from "./check-shared.mjs"
import { broke } from "./measure-shared.mjs"
import { EVAL_DIR, toolsOf, writeCases } from "./measure-skill-cases.mjs"
import { evalArgs, runEval, runsOf } from "./measure-skill-eval.mjs"
import { copiesOf } from "./measure-skill-follow-copies.mjs"
import { pluginOf, skillsOf, toolIdsOf, unpackPackage, versionOf } from "./measure-skill-package.mjs"
import { HOST, workspaces } from "./measure-skill-serve.mjs"
import { PACKAGE_DIR, TOKEN_BYTES, makeRunDir, progress, removeRun, stopCalls } from "./measure-skill-run.mjs"

/** The name the measurement is written under in the sessions file, and the run's directory is named by. */
export const MEASUREMENT = "skill-build"
/** The directory of the state directory that holds the engine. */
export const ENGINE_DIR = "engine"

/**
 * What a run that runs sessions makes, for it to remove: `{ kept, work, server, runDir, close }`, the three made by
 * `openRun` and `kept`, the traces of the runs the command kept, whose directories are removed at the end. `close`
 * stops the servers and removes what the run made, and is called when the run ends. A SIGINT or SIGTERM stops the
 * command, removes the same and ends the run with `EXIT_FAILED`; what is under `dir` stays.
 */
export function runScope() {
  const scope = { kept: [], work: undefined, server: undefined, runDir: undefined }
  const removeAll = () => removeRun({ kept: scope.kept, work: scope.work, runDir: scope.runDir })
  scope.close = () => {
    scope.work?.close()
    scope.server?.closeAllConnections()
    scope.server?.close()
    removeAll()
  }
  const interrupted = (signal) => () => {
    stopCalls()
    removeAll()
    console.error(`interrupted by ${signal}`)
    process.exit(EXIT_FAILED)
  }
  process.once("SIGINT", interrupted("SIGINT"))
  process.once("SIGTERM", interrupted("SIGTERM"))
  return scope
}

/**
 * Makes the run's directory and the package in it, and the server that makes the sessions' working directories (put
 * into `scope`): `directoriesOf` maps the name of a case to the directories its working directory is made of. It
 * gives the package's `plugin`, `skills`, `tools` and `version`, `copyOf` (see `copiesOf`) and the `workspaceUrl`.
 */
export async function openRun(scope, state, directoriesOf) {
  scope.runDir = makeRunDir(MEASUREMENT)
  const pristine = join(scope.runDir, PACKAGE_DIR)
  unpackPackage(ROOT, pristine)
  const plugin = pluginOf(pristine)
  const token = randomBytes(TOKEN_BYTES).toString("hex")
  scope.work = workspaces((caseName) => directoriesOf.get(caseName), token)
  scope.server = http.createServer(scope.work.handler)
  return {
    plugin,
    skills: skillsOf(pristine),
    tools: toolsOf(plugin, toolIdsOf(pristine)),
    version: versionOf(pristine),
    copyOf: copiesOf({ runDir: scope.runDir, pristine, state }),
    workspaceUrl: `http://${HOST}:${await listen(scope.server)}/${token}`,
  }
}

/**
 * Runs `cases`, `[{ id, request, ... }]`, in `copy` of the package with the command `claude`, and gives `{ result,
 * ended }`: the command's result and its runs (see `runsOf`). `written` is what `writeCases` takes besides the cases,
 * `evaluated` what `evalArgs` takes besides the files of the run; both files are named by `key` and kept in the run's
 * directory. `announce` is the line of progress said before the command starts, and `label` names the run in the
 * error thrown when the command leaves no result. The traces of the runs are added to `scope.kept`.
 */
export async function runCases(scope, { claude, copy, key, label, announce, cases, written, evaluated }) {
  rmSync(join(copy, EVAL_DIR), { recursive: true, force: true })
  const specs = cases.map(({ id, request }) => ({ id, request }))
  writeCases(copy, specs, written)
  const resultFile = join(scope.runDir, `result-${key}.json`)
  const args = evalArgs(copy, {
    ...evaluated,
    resultFile,
    outputDir: join(scope.runDir, `report-${key}`),
    judgeModel: undefined,
  })
  progress(announce)
  let lastLine = ""
  const { status, signal, result } = await runEval(claude, args, {
    resultFile,
    onLine: (line) => (lastLine = line),
  })
  if (result === undefined) {
    throw new Error(`the command left no result for ${label} (${signal ?? `exit ${status}`}): ${lastLine}`)
  }
  const ended = runsOf(result)
  scope.kept.push(...ended.map((run) => run.trace).filter((trace) => trace !== undefined))
  return { result, ended }
}

/** Ends the run after its work: as not run for an error that says so, as broken for any other, else not at all. */
export function endedBy(failure) {
  if (failure?.notRun) notRun(failure.message)
  else if (failure) broke(failure)
}
