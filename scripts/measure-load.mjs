import { createRequire } from "node:module"
import { join } from "node:path"
import { firstLine } from "./measure-shared.mjs"

/** The viewports of every page: a copy of the check's own defaults, which a plain script cannot import. */
export const VIEWPORTS = ["1440x900", "375x812-touch"]
/** The window viewport: the first of `VIEWPORTS`. */
export const WINDOW = VIEWPORTS[0]
/** The touch viewport: the second of `VIEWPORTS`. */
export const TOUCH = VIEWPORTS[1]
/** The colour scheme of every load. */
export const SCHEME = "light"
/** How long a page may take to load, and one step of a walk, in milliseconds. */
const LOAD_MS = 30_000
/** How a request that is stopped is told to the page. */
const BLOCKED = "blockedbyclient"
/** The form of a viewport's name. */
const VIEWPORT_FORM = /^(\d+)x(\d+)(-touch)?$/

/** Waits for two animation frames, and for the page's fonts first when `fonts` is true. Evaluated inside a page. */
export const settleIn = async (fonts) => {
  if (fonts) await document.fonts.ready
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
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

/** The width, the height and the touch of a viewport's name such as `375x812-touch`. */
export function viewportOf(label) {
  const [, width, height, touch] = VIEWPORT_FORM.exec(label) ?? []
  if (width === undefined) throw new Error(`not a viewport: ${label}`)
  return { width: Number(width), height: Number(height), touch: touch !== undefined }
}

/**
 * Opens one page in a fresh context as the check does: the viewport, the light scheme, reduced motion; every
 * request to another origin than `origin` stopped; loaded, its fonts ready and two frames settled.
 */
export async function openLoad(browser, origin, url, label) {
  const { width, height, touch } = viewportOf(label)
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: SCHEME,
    reducedMotion: "reduce",
    ...(touch && { isMobile: true, hasTouch: true }),
  })
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(BLOCKED),
    )
    const page = await context.newPage()
    page.setDefaultTimeout(LOAD_MS)
    await page.goto(url, { waitUntil: "load", timeout: LOAD_MS })
    await page.evaluate(settleIn, true)
    return { context, page, viewport: { width, height } }
  } catch (error) {
    await context.close().catch(() => {})
    throw error
  }
}
