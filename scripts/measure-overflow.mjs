/**
 * Counts how often the overflow check of `webui_page_read` agrees with what a person gets from the page. The oracle
 * loads each page as the check does and moves it with the browser's own input (the arrow keys and a wheel in a
 * window, a swipe at a touch viewport), reading where the visual viewport is; when no input moves it, a script tries
 * to. In a window the check's findings of `horizontal_overflow` are counted against whether the page scrolls; at the
 * touch viewport the findings of either rule against whether the page scrolls or is shown shrunk, and the report
 * shows which rule it was, by what the page does and its viewport tag; the selector of each finding is resolved
 * against the element that causes the overflow. Pages: the written cases (`scripts/fixtures/measure/overflow`), the
 * pages of the Bootstrap 3, MDN and GOV.UK corpora, and the real pages that fit at the touch viewport once more with
 * each of ten kinds of cause added to them, at two places. Markdown goes to standard output, progress to standard
 * error. It passes and fails nothing. It needs the build (`pnpm run build`), the engine (`engine install`) and the
 * corpora (`pnpm run measure:fetch`). Flags: `--state-dir <dir>`, `--corpus-dir <dir>`, `--kind <kind>[,<kind>…]`
 * (`cases`, `bootstrap3`, `mdn`, `govuk`), `--page <text>` to keep the pages whose path holds the text,
 * `--cause <name>[,<name>…]` to add only those causes (`none` adds none), `--jobs <n>` calls of the check at once
 * (default 4; the oracle's loads run `ORACLE_JOBS` at a time), `--out <file>` to write every load as JSON. Exit 0:
 * counted. 1: broke, or a flag is wrong. 2: not run, since the build, the engine or a corpus is missing.
 */
import { existsSync } from "node:fs"
import { join } from "node:path"
import { CLI_FILE, EXIT_FAILED, listen, notRun, stateDir } from "./check-shared.mjs"
import { callCheck, checkPages } from "./measure-check.mjs"
import { CORPORA, corpusOrNotRun } from "./measure-corpora.mjs"
import { SCHEME, TOUCH, VIEWPORTS, openBrowser } from "./measure-load.mjs"
import { CAUSE_NAMES, changeCause, queryOf } from "./measure-overflow-causes.mjs"
import { RULE, checkSideOf, loadRecord } from "./measure-overflow-judge.mjs"
import { MIN_MOVE, measureLoad } from "./measure-overflow-oracle.mjs"
import { KINDS, causeLoads, handlerOf, listPages, loadsOf } from "./measure-overflow-pages.mjs"
import { reportText } from "./measure-overflow-print.mjs"
import { CORPUS_KINDS, urlOf } from "./measure-pages.mjs"
import { serveAll } from "./measure-serve.mjs"
import { broke, firstLine, option, pool, writeOut } from "./measure-shared.mjs"

/** How many calls of the check run at once unless `--jobs` says. */
const DEFAULT_JOBS = 4
/**
 * How many of the oracle's loads run at once. Measured on the written cases and the Bootstrap 3 pages with every
 * cause (478 loads), twice with one at a time and twice with four at once: the class, the shrunk, the outcomes, the
 * selectors and what each names were the same for every load in all four runs, and the four reports were the same
 * bytes; only the pixels a swipe moved a page by differed, as they do between two runs of one load. The run took 580
 * seconds with one at a time and 239 with four.
 */
const ORACLE_JOBS = 4
/** After how many loads of the oracle a line of progress is printed. */
const PROGRESS_EVERY = 25
/** The value of `--cause` that adds no cause. */
const NO_CAUSE = "none"
/** Where the written cases are, under `scripts/`; they are imported only when they are measured. */
const CASES_PATH = "fixtures/measure/overflow/index.mjs"
/** The address of the module that holds the written cases. */
const CASES_FILE = new URL(CASES_PATH, import.meta.url)
/** How many milliseconds make a second. */
const SECOND = 1000

const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)
/** Ends the run before it starts, for a flag that is wrong. */
function usage(message) {
  console.error(message)
  process.exit(EXIT_FAILED)
}
/** A time in milliseconds as seconds, to a tenth. */
const seconds = (milliseconds) => (milliseconds / SECOND).toFixed(1)

const asked = option(argv, "--kind")?.split(",")
const unknown = (asked ?? []).filter((kind) => !KINDS.includes(kind))
if (unknown.length > 0) usage(`unknown kind: ${unknown.join(", ")}; the kinds are ${KINDS.join(", ")}`)
const kinds = asked ? KINDS.filter((kind) => asked.includes(kind)) : KINDS
const wanted = option(argv, "--cause")
const wantedCauses = wanted === undefined ? CAUSE_NAMES : wanted === NO_CAUSE ? [] : wanted.split(",")
const unknownCauses = wantedCauses.filter((cause) => !CAUSE_NAMES.includes(cause))
if (unknownCauses.length > 0)
  usage(`unknown cause: ${unknownCauses.join(", ")}; the causes are ${CAUSE_NAMES.join(", ")}, or ${NO_CAUSE}`)
const causes = CAUSE_NAMES.filter((cause) => wantedCauses.includes(cause))
const jobs = Number(option(argv, "--jobs") ?? DEFAULT_JOBS)
if (!Number.isInteger(jobs) || jobs < 1)
  usage("--jobs takes a whole number of 1 or more, how many calls of the check run at once")
const only = option(argv, "--page")

if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
const state = stateDir(argv, process.env)
const engineDir = join(state, "engine")
if (!existsSync(join(engineDir, "engine.json")))
  notRun("the engine is not installed; run: web-ui-tools-cli engine install")
/** What each kind of page is made from: a corpus's directory, or the written cases. */
const sources = {}
for (const kind of kinds.filter((one) => CORPUS_KINDS.includes(one)))
  sources[kind] = corpusOrNotRun(argv, process.env, kind)
if (kinds.includes("cases")) {
  sources.cases = await import(CASES_FILE.href).then(
    ({ OVERFLOW_CASES, pageOf }) => ({ cases: OVERFLOW_CASES, pageOf }),
    (error) => notRun(`the written cases cannot be read from ${CASES_PATH}: ${firstLine(error.message)}`),
  )
}

let failure
let server
let opened
try {
  opened = await openBrowser(engineDir)
  server = serveAll(kinds.map((kind) => handlerOf(kind, sources[kind], { change: changeCause })))
  const origin = `http://localhost:${await listen(server)}`
  const pages = kinds
    .flatMap((kind) => listPages(kind, sources[kind]))
    .filter((one) => only === undefined || one.page.includes(only))
  const spent = { check: 0, oracle: 0 }

  /**
   * Reads the loads through the check, `jobs` calls at once, and then each through the oracle: the records. A page
   * is sent once, with the name `label` and its number, whatever the number of viewports it is loaded at.
   */
  async function measure(loads, viewports, label) {
    const names = new Map()
    const nameOf = (load) => {
      const key = `${load.kind} ${load.page} ${load.added?.cause} ${load.added?.at}`
      if (!names.has(key)) names.set(key, `${label}${names.size}`)
      return names.get(key)
    }
    const named = loads.map((load) => ({
      ...load,
      name: nameOf(load),
      url: `${urlOf(origin, load.page)}${load.added ? queryOf(load.added) : ""}`,
    }))
    const sent = [...new Map(named.map(({ name, url }) => [name, { name, url }])).values()]
    const call = (batch) => callCheck(CLI_FILE, state, batch, { viewports, schemes: [SCHEME] })
    let since = Date.now()
    const checked = await checkPages(sent, call, {
      jobs,
      onBatch: (done, all) => progress(`check ${done} of ${all}`),
    })
    spent.check += Date.now() - since
    since = Date.now()
    const records = await pool(named, ORACLE_JOBS, async (load, at) => {
      const check = checkSideOf(checked.get(load.name), load.name, load.viewport)
      const selectors = check.findings.filter((one) => one.rule === RULE.overflow).map((one) => one.selector)
      const spec = {
        origin,
        url: load.url,
        viewport: load.viewport,
        causeId: load.labels?.cause ?? null,
        added: load.added !== undefined,
      }
      const oracle = await measureLoad(opened.browser, spec, selectors)
      if ((at + 1) % PROGRESS_EVERY === 0) progress(`oracle ${at + 1} of ${named.length}`)
      return loadRecord({ load, check, oracle, already: load.already })
    })
    spent.oracle += Date.now() - since
    return records
  }

  const plain = await measure(loadsOf(pages, VIEWPORTS), VIEWPORTS, "p")
  const added = causeLoads(plain, causes)
  progress(`${added.length} loads with a cause added`)
  const withCauses = added.length > 0 ? await measure(added, [TOUCH], "a") : []
  const corpora = Object.fromEntries(
    kinds.filter((kind) => CORPUS_KINDS.includes(kind)).map((kind) => [kind, CORPORA[kind].revision]),
  )
  const engine = { browser: opened.version }
  const loads = [...plain, ...withCauses]
  console.log(reportText({ engine, corpora, kinds, viewports: VIEWPORTS, touch: TOUCH, scheme: SCHEME, causes, loads }))
  progress(`the check took ${seconds(spent.check)} s, the oracle ${seconds(spent.oracle)} s`)
  const file = writeOut(argv, {
    measurement: "overflow",
    engine,
    corpora,
    viewports: VIEWPORTS,
    color_scheme: SCHEME,
    min_move: MIN_MOVE,
    causes,
    loads,
  })
  if (file) progress(`wrote ${file}`)
} catch (error) {
  failure = error
} finally {
  await opened?.browser.close().catch(() => {})
  server?.closeAllConnections()
  server?.close()
}
if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
