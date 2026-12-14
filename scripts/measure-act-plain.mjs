import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { SCHEME, TAGS, VIEWPORT } from "./measure-act-cases.mjs"
import { firstLine } from "./measure-shared.mjs"

/** How long a page may take to load, in milliseconds. */
const LOAD_MS = 30_000
/** How long the whole of one plain run may take, in milliseconds. */
const RUN_MS = 60_000
/** What a run that took too long says. */
const TOO_LONG = "took over 60 seconds"
/** What a run says when the page went to another address before the rules ran. */
const LEFT_TEXT = "the page went to another address before the rules ran"
/** A small complete document, on which every rule that can run does. */
const SMALL_PAGE = '<!doctype html><html lang="en"><title>t</title><main><h1>h</h1><p>p</p></main>'
/** How a request that is stopped is told to the page. */
const BLOCKED = "blockedbyclient"
/** The width and the height the viewport names. */
const [WIDTH, HEIGHT] = VIEWPORT.split("x").map(Number)

/** Loads the rules of axe-core from the engine's install: its rules, its version and its script's text. */
export function readAxe(engineDir) {
  const axe = createRequire(join(engineDir, "package.json"))("axe-core")
  const source = readFileSync(join(engineDir, "node_modules", "axe-core", "axe.min.js"), "utf8")
  return { rules: axe.getRules(), version: axe.version, source }
}

/** Starts the engine's browser; when it does not start, throws an error with `notRun` set. */
export async function openBrowser(engineDir) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = join(engineDir, "browsers")
  const { chromium } = createRequire(join(engineDir, "package.json"))("playwright-core")
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true }).catch((error) => {
    throw Object.assign(new Error(`the engine's browser did not start: ${firstLine(error.message)}`), { notRun: true })
  })
  return { browser, version: browser.version() }
}

/** Runs the rules in the page of a loaded document and gives the ids they reported and could not decide. */
const runAxe = (tags) =>
  window.axe.run(document, { runOnly: { type: "tag", values: tags } }).then((results) => ({
    url: location.href,
    violations: results.violations.map((rule) => rule.id),
    incomplete: results.incomplete.map((rule) => rule.id),
  }))

/** Runs the rules in the page and gives the ids of every rule that ran: each is in one of the four lists of results. */
const runAxeAll = (tags) =>
  window.axe
    .run(document, { runOnly: { type: "tag", values: tags } })
    .then((results) =>
      ["passes", "violations", "incomplete", "inapplicable"].flatMap((list) => results[list].map((rule) => rule.id)),
    )

/** Which rules run under the check's tags, found out by running them on a small complete page: their sorted ids. */
export async function ranRules(browser, source) {
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, colorScheme: SCHEME })
  try {
    const page = await context.newPage()
    await page.setContent(SMALL_PAGE)
    await page.evaluate(source)
    return [...new Set(await page.evaluate(runAxeAll, TAGS))].sort()
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * Runs axe-core plainly on a test case: a fresh context, every request to another host than `origin` stopped, the
 * script put into every frame and run with the check's tags and nothing else. Gives `{ url, violations, incomplete }`
 * or `{ error }`, with `left` (the page went elsewhere) and `outside` (the other hosts it asked for).
 */
export async function plainAnswer(browser, source, origin, url) {
  const outside = new Set()
  let page
  let navigations = 0
  let loaded
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, colorScheme: SCHEME })
  const run = async () => {
    await context.route("**/*", (route) => {
      const { origin: from, host } = new URL(route.request().url())
      if (from === origin) return route.continue()
      outside.add(host)
      return route.abort(BLOCKED)
    })
    page = await context.newPage()
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) navigations += 1
    })
    await page.goto(url, { waitUntil: "load", timeout: LOAD_MS })
    loaded = navigations
    for (const frame of page.frames()) await frame.evaluate(source).catch(() => {})
    return page.evaluate(runAxe, TAGS)
  }
  let timer
  const late = new Promise((done) => {
    timer = setTimeout(() => done({ error: TOO_LONG }), RUN_MS)
  })
  try {
    const raw = await Promise.race([run().catch((error) => ({ error: firstLine(error.message) })), late])
    const left = loaded !== undefined && (navigations !== loaded || page.url() !== url)
    const told = raw.error !== undefined && left ? { error: LEFT_TEXT } : raw
    return { ...told, left, outside: [...outside].sort() }
  } finally {
    clearTimeout(timer)
    await context.close().catch(() => {})
  }
}
