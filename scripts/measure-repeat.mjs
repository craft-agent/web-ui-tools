/**
 * Counts whether checking an unchanged page twice gives the same report and the same screenshot, and how long a call
 * takes. It holds the tools against themselves, so it has no expected answer: it counts what differs between runs, and
 * each difference is settled by reading it. Part `checks`: every page is checked `--passes` times through
 * `webui_page_read`, and a load whose answer differs in some check is checked that many times again alone. Part
 * `shots`: every page is saved twice through `webui_screenshot_create` and the two folders are compared at a
 * threshold of 0 through `webui_screenshot_compare`; a load that changed is saved twice more alone. Part `time`: calls
 * of 1, 2, 10, 20 and 24 loads over the first ten pages of each kind, one at a time, timed. Pages: every test case of
 * the ACT corpus that is a page, the written cases of visible focus, of overflow and of a fade, and the pages of the
 * Bootstrap 3, MDN and GOV.UK corpora, in the light scheme. Markdown goes to standard output, progress to standard
 * error. It passes and fails nothing, and what it saves it saves in a directory it makes for the run and removes at
 * the end. It needs the build (`pnpm run build`), the engine (`engine install`) and the corpora
 * (`pnpm run measure:fetch`). Flags: `--state-dir <dir>`, `--corpus-dir <dir>`,
 * `--kind <kind>[,<kind>…]` (`act`, `focus`, `overflow`, `fade`, `bootstrap3`, `mdn`, `govuk`), `--page <text>` to
 * keep the pages whose path holds the text, `--passes <n>` (default 5, at least 2), `--jobs <n>` calls at once
 * (default 4), `--part <part>[,<part>…]` (`checks`, `shots`, `time`; default all), `--out <file>` to write every load
 * and every timed call as JSON, `--keep <dir>` to copy there the image of each pair of screenshots that changed.
 * Exit 0: counted. 1: broke, or a flag is wrong. 2: not run, since the build, the engine or a corpus is missing.
 */
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CLI_FILE, EXIT_FAILED, listen, notRun, stateDir } from "./check-shared.mjs"
import { callCheck } from "./measure-check.mjs"
import { CORPORA, corpusOrNotRun } from "./measure-corpora.mjs"
import { ACT_PATH } from "./measure-focus-pages.mjs"
import { SCHEME } from "./measure-load.mjs"
import { runChecks } from "./measure-repeat-checks.mjs"
import { CORPUS_OF, KINDS, handlerOf, listPages, nameAll } from "./measure-repeat-pages.mjs"
import { reportText } from "./measure-repeat-print.mjs"
import { runShots } from "./measure-repeat-shots.mjs"
import { runTiming, timingPlan } from "./measure-repeat-time.mjs"
import { screenshotCalls } from "./measure-repeat-tools.mjs"
import { serveAll } from "./measure-serve.mjs"
import { broke, firstLine, option, writeOut } from "./measure-shared.mjs"

/** The parts of the measurement, in the order they run. */
const PARTS = ["checks", "shots", "time"]
/** How many passes of the checks there are unless `--passes` says. */
const DEFAULT_PASSES = 5
/** The fewest passes that can be compared. */
const LEAST_PASSES = 2
/** How many calls run at once unless `--jobs` says. */
const DEFAULT_JOBS = 4
/** The start of the name of the directory made for the run. */
const RUN_DIR_PREFIX = "web-ui-repeat-"
/** How long a run that is ended waits for its calls to stop, in milliseconds. */
const STOP_WAIT_MS = 10_000
/** How often a run that is ended looks whether its calls have stopped, in milliseconds. */
const STOP_POLL_MS = 100
/** Where the written cases are, under `scripts/`; they are imported only when they are measured. */
const CASES_PATH = {
  focus: "fixtures/measure/focus/index.mjs",
  overflow: "fixtures/measure/overflow/index.mjs",
  fade: "fixtures/measure/fade/index.mjs",
}
/** The name each module of written cases gives its list. */
const CASES_EXPORT = { focus: "FOCUS_CASES", overflow: "OVERFLOW_CASES", fade: "FADE_CASES" }
/** What the report says the browser's version was read from. */
const FROM = { manifest: "a screenshot manifest", record: "the engine's own record" }

/** The flags the run was given. */
const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)
/** Ends the run before it starts, for a flag that is wrong. */
function usage(message) {
  console.error(message)
  process.exit(EXIT_FAILED)
}
/** The names a flag lists, each one of `known`, in the order of `known`; the whole of `known` when the flag is absent. */
function listed(flag, known) {
  const asked = option(argv, flag)?.split(",")
  const unknown = (asked ?? []).filter((one) => !known.includes(one))
  if (unknown.length > 0) usage(`unknown ${flag.slice(2)}: ${unknown.join(", ")}; they are ${known.join(", ")}`)
  return asked ? known.filter((one) => asked.includes(one)) : known
}
/** The whole number a flag gives, or `usage` when it is not one of at least `least`. */
function count(flag, fallback, least, what) {
  const given = option(argv, flag)
  const value = given === undefined ? fallback : Number(given)
  if (!Number.isInteger(value) || value < least) usage(`${flag} takes a whole number of ${least} or more, ${what}`)
  return value
}

/** The kinds of pages measured. */
const kinds = listed("--kind", KINDS)
/** The parts of the measurement that run. */
const parts = listed("--part", PARTS)
/** How many times each page is checked. */
const passes = count("--passes", DEFAULT_PASSES, LEAST_PASSES, "how many times each page is checked")
/** How many calls run at once. */
const jobs = count("--jobs", DEFAULT_JOBS, 1, "how many calls run at once")
/** The text a page's path must hold to be kept, or none. */
const only = option(argv, "--page")
/** The directory the images of the pairs that changed are copied to, or none. */
const keepDirectory = option(argv, "--keep")

if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
/** The state directory the calls keep to. */
const state = stateDir(argv, process.env)
const engineDir = join(state, "engine")
/** The engine's own record, which holds the browser's version. */
const recordFile = join(engineDir, "engine.json")
if (!existsSync(recordFile)) notRun("the engine is not installed; run: web-ui-tools-cli engine install")
/** What each kind of page is made from: a corpus's directory, or the written cases. */
const sources = {}
for (const kind of kinds.filter((one) => CORPUS_OF[one])) {
  const directory = corpusOrNotRun(argv, process.env, CORPUS_OF[kind])
  sources[kind] = kind === "act" ? join(directory, ...ACT_PATH) : directory
}
for (const kind of kinds.filter((one) => CASES_PATH[one])) {
  const file = new URL(CASES_PATH[kind], import.meta.url)
  sources[kind] = await import(file.href).then(
    (loaded) => ({ cases: loaded[CASES_EXPORT[kind]], pageOf: loaded.pageOf }),
    (error) => notRun(`the written cases cannot be read from ${CASES_PATH[kind]}: ${firstLine(error.message)}`),
  )
}

/** What broke the run, when something did. */
let failure
/** The server of the pages, while it is up. */
let server
/** The directory made for the run, when the run saves. */
let runDir
/** Removes the directory made for the run, when there is one. */
const removeRunDir = () => {
  if (runDir !== undefined) rmSync(runDir, { recursive: true, force: true })
}
/**
 * Stops the calls still running, which are the children of this process, and waits for them to end: a call of a tool
 * that saves makes the output directory again when it ends after the directory is gone.
 */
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
/** Ends the run on a signal, after its calls are stopped and the directory made for it is gone. */
const interrupted = (signal) => () => {
  stopCalls()
  removeRunDir()
  console.error(`interrupted by ${signal}`)
  process.exit(EXIT_FAILED)
}
process.on("exit", removeRunDir)
process.once("SIGINT", interrupted("SIGINT"))
process.once("SIGTERM", interrupted("SIGTERM"))
try {
  if (keepDirectory !== undefined) mkdirSync(keepDirectory, { recursive: true })
  if (parts.includes("shots")) runDir = mkdtempSync(join(tmpdir(), RUN_DIR_PREFIX))
  server = serveAll(kinds.map((kind) => handlerOf(kind, sources[kind])))
  const origin = `http://localhost:${await listen(server)}`
  const pages = nameAll(
    kinds
      .flatMap((kind) => listPages(kind, sources[kind]))
      .filter((one) => only === undefined || one.page.includes(only)),
    origin,
  )
  if (pages.length === 0) progress("no page matches --kind and --page")
  const call = (batch, viewports, schemes = [SCHEME]) => callCheck(CLI_FILE, state, batch, { viewports, schemes })
  const data = { kinds, passes, jobs, parts }
  data.pages = Object.fromEntries(kinds.map((kind) => [kind, pages.filter((one) => one.kind === kind).length]))
  data.corpora = Object.fromEntries(
    kinds.filter((kind) => CORPUS_OF[kind]).map((kind) => [CORPUS_OF[kind], CORPORA[CORPUS_OF[kind]].revision]),
  )
  let shotsBrowser
  if (parts.includes("checks")) data.checks = await runChecks({ pages, call, passes, jobs, progress })
  if (parts.includes("shots")) {
    const { create, compare } = screenshotCalls(state, runDir)
    const shots = await runShots({ pages, create, compare, jobs, keep: keepDirectory, progress })
    data.shots = shots.loads
    shotsBrowser = shots.browser
  }
  if (parts.includes("time")) data.time = await runTiming({ plan: timingPlan(pages), call, progress })
  data.browser =
    shotsBrowser === undefined
      ? { version: JSON.parse(readFileSync(recordFile, "utf8")).browser?.version, source: FROM.record }
      : { version: shotsBrowser, source: FROM.manifest }
  console.log(reportText(data))
  const file = writeOut(argv, {
    measurement: "repeat",
    browser: data.browser,
    corpora: data.corpora,
    kinds,
    pages: data.pages,
    passes,
    jobs,
    parts,
    scheme: SCHEME,
    checks: data.checks,
    shots: data.shots,
    time: data.time,
  })
  if (file) progress(`wrote ${file}`)
} catch (error) {
  failure = error
} finally {
  server?.closeAllConnections()
  server?.close()
  removeRunDir()
}
if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
