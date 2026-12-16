/**
 * Counts how often the accessibility check of `webui_page_read` reaches the outcome the W3C's ACT rules test cases
 * expect, and how often axe-core run plainly in the engine's browser does. Which rules the check runs is measured, not
 * read from their tags: axe-core leaves some rules out of a run by tag. Each test case of an ACT rule that a rule
 * which runs names is loaded once from a local server, and its three answers (what ACT expects, the check's, the
 * plain run's) are counted and printed as Markdown on standard output; progress goes to standard error. It passes and
 * fails nothing. It needs the build (`pnpm run build`), the engine (`engine install`) and the corpus
 * (`pnpm run measure:fetch`). Flags: `--state-dir <dir>`, `--corpus-dir <dir>`, `--rule <id>[,<id>…]` to measure
 * only those ACT rules, `--jobs <n>` loads and calls at once (default 4), `--out <file>` to write every record as
 * JSON. Exit 0: counted. 1: broke, or a rule named is unknown. 2: not run, since the build, the engine or the corpus
 * is missing.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { CLI_FILE, EXIT_FAILED, listen, notRun, stateDir } from "./check-shared.mjs"
import {
  SCHEME,
  VIEWPORT,
  answerOfEntry,
  answerOfPlain,
  asksRefresh,
  coverageOf,
  outcomeOf,
} from "./measure-act-cases.mjs"
import { callCheck, checkPages } from "./measure-check.mjs"
import { plainAnswer, ranRules, readAxe } from "./measure-act-plain.mjs"
import { openBrowser } from "./measure-load.mjs"
import { reportText } from "./measure-act-print.mjs"
import { CORPORA, corpusOrNotRun } from "./measure-corpora.mjs"
import { broke, option, pool, writeOut } from "./measure-shared.mjs"
import { serveFiles } from "./measure-serve.mjs"

/** Where the corpus keeps the test cases, under its directory. */
const CASES_PATH = ["content-assets", "wcag-act-rules"]
/** The URL path the test cases' pages ask for their assets under. */
const PREFIX = "/WAI/content-assets/wcag-act-rules/"
/** How many loads and calls run at once unless `--jobs` says. */
const DEFAULT_JOBS = 4
/** After how many test cases of the plain run a line of progress is printed. */
const PROGRESS_EVERY = 50

const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)
/** The name the check's call gives the page of the test case at this position. */
const pageName = (at) => `t${at}`

/** The side of a record: the answer, its outcome and the marks it keeps. */
function sideOf(expected, answer, extra) {
  const { ran, why, reported, undecided, other } = answer
  return {
    outcome: outcomeOf(expected, answer),
    ran,
    ...(why !== undefined && { why }),
    reported,
    undecided,
    ...extra(answer),
    other,
  }
}

/** The record of one test case from its two answers. */
function recordOf({ entry, rule, path, refresh }, check, raw, url) {
  const plain = answerOfPlain(raw, url, rule.rules)
  const { testcaseId: id, testcaseTitle: title, expected } = entry
  return {
    id,
    act: rule.act,
    title,
    expected,
    path,
    refresh,
    outside: raw.outside ?? [],
    check: sideOf(expected, check, ({ frames }) => ({ frames })),
    plain: sideOf(expected, plain, ({ left }) => ({ left })),
  }
}

/** Reads the test cases to measure, the engine's rules and the choice `--rule` makes, or exits when a rule is unknown. */
function planOf(directory, axe, ran) {
  const { testcases } = JSON.parse(readFileSync(join(directory, "testcases.json"), "utf8"))
  const coverage = coverageOf(testcases, axe.rules, ran)
  const named = option(argv, "--rule")?.split(",")
  const unknown = (named ?? []).filter((id) => !coverage.covered.some((rule) => rule.act === id))
  if (unknown.length > 0) throw Object.assign(new Error(`unknown rule: ${unknown.join(", ")}`), { usage: true })
  const covered = named ? coverage.covered.filter((rule) => named.includes(rule.act)) : coverage.covered
  const { notRun: rulesNotRun, unmapped, gone, tagged } = coverage
  const corpus = {
    name: "act",
    revision: CORPORA.act.revision,
    cases: testcases.length,
    rules: new Set(testcases.map((one) => one.ruleId)).size,
  }
  return { covered, corpus, tagged, notCovered: { notRun: rulesNotRun, unmapped, gone } }
}

const jobs = Number(option(argv, "--jobs") ?? DEFAULT_JOBS)
if (!Number.isInteger(jobs) || jobs < 1) {
  console.error("--jobs takes a whole number of 1 or more")
  process.exit(EXIT_FAILED)
}
if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
const state = stateDir(argv, process.env)
const engineDir = join(state, "engine")
if (!existsSync(join(engineDir, "engine.json")))
  notRun("the engine is not installed; run: web-ui-tools-cli engine install")
const directory = join(corpusOrNotRun(argv, process.env, "act"), ...CASES_PATH)

let failure
let server
let opened
try {
  const axe = readAxe(engineDir)
  opened = await openBrowser(engineDir)
  const ran = await ranRules(opened.browser, axe.source)
  const plan = planOf(directory, axe, ran)
  server = serveFiles(directory, { prefix: PREFIX })
  const origin = `http://localhost:${await listen(server)}`
  const cases = plan.covered.flatMap((rule) =>
    rule.cases.map((entry) => {
      const markup = readFileSync(join(directory, entry.relativePath), "utf8")
      return {
        entry,
        rule,
        path: entry.relativePath,
        refresh: asksRefresh(markup),
        url: `${origin}${PREFIX}${entry.relativePath}`,
      }
    }),
  )
  const raws = await pool(cases, jobs, async ({ url }, at) => {
    if ((at + 1) % PROGRESS_EVERY === 0) progress(`plain ${at + 1} of ${cases.length}`)
    return plainAnswer(opened.browser, axe.source, origin, url)
  })
  const pages = cases.map(({ url }, at) => ({ name: pageName(at), url }))
  const call = (batch) => callCheck(CLI_FILE, state, batch, { viewports: [VIEWPORT], schemes: [SCHEME] })
  const checked = await checkPages(pages, call, { jobs, onBatch: (done, all) => progress(`check ${done} of ${all}`) })
  const records = cases.map((one, at) =>
    recordOf(one, answerOfEntry(checked.get(pageName(at)), pageName(at), one.rule.rules), raws[at], one.url),
  )
  const engine = { rules: axe.version, browser: opened.version, ran: ran.length, tagged_not_run: plan.tagged }
  console.log(reportText({ ...plan, engine, viewport: VIEWPORT, scheme: SCHEME, records }))
  const rules = plan.covered.map(({ act, name, approved, rules: mapped, outside }) => ({
    act,
    name,
    approved,
    rules: mapped,
    outside,
  }))
  const file = writeOut(argv, {
    measurement: "act",
    corpus: plan.corpus,
    engine,
    viewport: VIEWPORT,
    color_scheme: SCHEME,
    rules,
    not_covered: {
      rules_not_run: plan.notCovered.notRun,
      unmapped: plan.notCovered.unmapped,
      gone: plan.notCovered.gone,
    },
    cases: records,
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
else if (failure?.usage) {
  console.error(failure.message)
  process.exitCode = EXIT_FAILED
} else if (failure) broke(failure)
