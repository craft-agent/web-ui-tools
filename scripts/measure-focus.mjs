/**
 * Counts how often the focus check of `webui_page_read` agrees with what a screenshot shows. The oracle walks each
 * page with the real Tab key in the engine's browser and, for every stop, asks whether the pixels of the viewport
 * differ while it holds focus, from the image before it got focus and from the image after it lost it; the check's
 * findings are then matched to the stops by their selectors, and each stop is counted as found, missed, reported
 * with no fault or clean, or apart when the two cannot be compared. Pages: the ACT test cases of the rule on visible
 * focus, the written cases (`scripts/fixtures/measure/focus`), and the pages of the Bootstrap 3, MDN and GOV.UK
 * corpora. Markdown goes to standard output, progress to standard error. It passes and fails nothing. It needs the
 * build (`pnpm run build`), the engine (`engine install`) and the corpora (`pnpm run measure:fetch`). Flags:
 * `--state-dir <dir>`, `--corpus-dir <dir>`, `--kind <kind>[,<kind>…]` (`act`, `cases`, `bootstrap3`, `mdn`,
 * `govuk`), `--page <text>` to keep the pages whose path holds the text, `--jobs <n>` calls of the check at
 * once (default 4; the walks always run one at a time), `--out <file>` to write every load as JSON, `--shots <dir>`
 * to save crops of the stops worth looking at. Exit 0: counted. 1: broke, or a flag is wrong. 2: not run, since the
 * build, the engine or a corpus is missing.
 */
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { CLI_FILE, EXIT_FAILED, listen, notRun, stateDir } from "./check-shared.mjs"
import { callCheck, checkPages } from "./measure-check.mjs"
import { CORPORA, corpusOrNotRun } from "./measure-corpora.mjs"
import { openDiffer } from "./measure-focus-differ.mjs"
import { MIN_PIXELS, checkSideOf, loadRecord } from "./measure-focus-judge.mjs"
import { walkLoad } from "./measure-focus-oracle.mjs"
import { ACT_PATH, KINDS, handlerOf, listPages } from "./measure-focus-pages.mjs"
import { reportText } from "./measure-focus-print.mjs"
import { writeShots } from "./measure-focus-shots.mjs"
import { SCHEME, VIEWPORTS, openBrowser, viewportOf } from "./measure-load.mjs"
import { urlOf } from "./measure-pages.mjs"
import { serveAll } from "./measure-serve.mjs"
import { broke, firstLine, option, pool, writeOut } from "./measure-shared.mjs"

/** How many calls of the check run at once unless `--jobs` says. */
const DEFAULT_JOBS = 4
/**
 * How many walks run at once. One: when several pages paint at once in one browser, a shot can catch a page
 * half-painted. Measured: 11 of 1339 stops changed class between two runs with four walks at once, and none of the
 * stops outside media controls did with one.
 */
const WALK_JOBS = 1
/** After how many loads a line of progress is printed. */
const PROGRESS_EVERY = 25
/** The corpus each kind of page needs; the written cases need none. */
const CORPUS_OF = { act: "act", bootstrap3: "bootstrap3", mdn: "mdn", govuk: "govuk" }
/** Where the written cases are, under `scripts/`; they are imported only when they are measured. */
const CASES_PATH = "fixtures/measure/focus/index.mjs"
/** The address of the module that holds the written cases. */
const CASES_FILE = new URL(CASES_PATH, import.meta.url)

const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)
/** Ends the run before it starts, for a flag that is wrong. */
function usage(message) {
  console.error(message)
  process.exit(EXIT_FAILED)
}

const asked = option(argv, "--kind")?.split(",")
const unknown = (asked ?? []).filter((kind) => !KINDS.includes(kind))
if (unknown.length > 0) usage(`unknown kind: ${unknown.join(", ")}; the kinds are ${KINDS.join(", ")}`)
const kinds = asked ? KINDS.filter((kind) => asked.includes(kind)) : KINDS
const jobs = Number(option(argv, "--jobs") ?? DEFAULT_JOBS)
if (!Number.isInteger(jobs) || jobs < 1)
  usage("--jobs takes a whole number of 1 or more, how many calls of the check run at once")
const only = option(argv, "--page")
const shotsDirectory = option(argv, "--shots")

if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
const state = stateDir(argv, process.env)
const engineDir = join(state, "engine")
if (!existsSync(join(engineDir, "engine.json")))
  notRun("the engine is not installed; run: web-ui-tools-cli engine install")
/** What each kind of page is made from: a corpus's directory, or the written cases. */
const sources = {}
for (const kind of kinds.filter((one) => CORPUS_OF[one])) {
  const directory = corpusOrNotRun(argv, process.env, CORPUS_OF[kind])
  sources[kind] = kind === "act" ? join(directory, ...ACT_PATH) : directory
}
if (kinds.includes("cases")) {
  sources.cases = await import(CASES_FILE.href).then(
    ({ FOCUS_CASES, pageOf }) => ({ cases: FOCUS_CASES, pageOf }),
    (error) => notRun(`the written cases cannot be read from ${CASES_PATH}: ${firstLine(error.message)}`),
  )
}

let failure
let server
let opened
let differ
try {
  if (shotsDirectory !== undefined) mkdirSync(shotsDirectory, { recursive: true })
  opened = await openBrowser(engineDir)
  differ = await openDiffer(opened.browser)
  server = serveAll(kinds.map((kind) => handlerOf(kind, sources[kind])))
  const origin = `http://localhost:${await listen(server)}`
  const pages = kinds
    .flatMap((kind) => listPages(kind, sources[kind]))
    .filter((one) => only === undefined || one.page.includes(only))
    .map((one, at) => ({ ...one, url: urlOf(origin, one.page), name: `p${at}` }))
  const call = (batch) => callCheck(CLI_FILE, state, batch, { viewports: VIEWPORTS, schemes: [SCHEME] })
  const sent = pages.map(({ name, url }) => ({ name, url }))
  const checked = await checkPages(sent, call, { jobs, onBatch: (done, all) => progress(`check ${done} of ${all}`) })
  const loads = pages.flatMap((page) => VIEWPORTS.map((viewport) => ({ page, viewport })))
  const records = await pool(loads, WALK_JOBS, async ({ page, viewport }, at) => {
    const check = checkSideOf(checked.get(page.name), page.name, viewport)
    const spec = { origin, url: page.url, viewport, keepImages: shotsDirectory !== undefined }
    const walked = await walkLoad(
      opened.browser,
      differ,
      spec,
      check.findings.map((one) => one.selector),
    )
    const record = loadRecord({ page, viewport, check, walked, labels: page.labels })
    if (shotsDirectory !== undefined && walked.ran)
      await writeShots(shotsDirectory, differ, record, walked.images, viewportOf(viewport))
    if ((at + 1) % PROGRESS_EVERY === 0) progress(`walk ${at + 1} of ${loads.length}`)
    return record
  })
  const corpora = Object.fromEntries(
    kinds.filter((kind) => CORPUS_OF[kind]).map((kind) => [CORPUS_OF[kind], CORPORA[CORPUS_OF[kind]].revision]),
  )
  const engine = { browser: opened.version }
  const report = { engine, corpora, kinds, viewports: VIEWPORTS, scheme: SCHEME, minPixels: MIN_PIXELS, loads: records }
  console.log(reportText(report))
  const file = writeOut(argv, {
    measurement: "focus",
    engine,
    corpora,
    viewports: VIEWPORTS,
    color_scheme: SCHEME,
    min_pixels: MIN_PIXELS,
    loads: records,
  })
  if (file) progress(`wrote ${file}`)
} catch (error) {
  failure = error
} finally {
  await differ?.close()
  await opened?.browser.close().catch(() => {})
  server?.closeAllConnections()
  server?.close()
}
if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
