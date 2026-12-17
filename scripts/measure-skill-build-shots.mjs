import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { SCHEME, TOUCH, WINDOW, settleIn, viewportOf } from "./measure-load.mjs"
import { firstLine } from "./measure-shared.mjs"
import { LOAD_MS, NO_BROWSER, openContext } from "./measure-skill-build-browser.mjs"
import { serving } from "./measure-skill-follow-plants.mjs"

/** The widths a result is pictured at, by the name its files carry: a desktop window and a phone. */
export const SHOT_VIEWS = [
  { name: "window", viewport: WINDOW },
  { name: "phone", viewport: TOUCH },
]
/** How tall one picture is at most, in CSS pixels. */
export const SLICE_HEIGHT = 1400
/** How many pictures a view has at most. */
export const MOST_SLICES = 3

/** How long the walk down the page rests at each stop, in milliseconds. */
const STOP_MS = 150
/** How long the page rests at the top again before it is pictured, in milliseconds. */
const TOP_MS = 1000

/** The slices of a page `height` pixels tall: `[{ y, height }]`, from the top, at most MOST_SLICES; pure. */
export function slicesOf(height) {
  const count = Math.min(MOST_SLICES, Math.max(1, Math.ceil(height / SLICE_HEIGHT)))
  return Array.from({ length: count }, (_, at) => {
    const y = at * SLICE_HEIGHT
    return { y, height: Math.max(1, Math.min(SLICE_HEIGHT, height - y)) }
  })
}

/** The height of the whole page, evaluated inside it. */
const heightIn = () => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)

/** Scrolls to `top`, evaluated inside a page. */
const scrollIn = (top) => window.scrollTo({ top, left: 0, behavior: "instant" })

/** Walks down the page one screen at a time, resting at each stop, and returns to the top. */
async function walk(page, screen) {
  const height = await page.evaluate(heightIn)
  for (let top = screen; top < height; top += screen) {
    await page.evaluate(scrollIn, top)
    await delay(STOP_MS)
  }
  await page.evaluate(scrollIn, 0)
  await delay(TOP_MS)
}

/** Pictures one view of the page at `url` into `out`: `{ names, cut }`. */
async function shotView(browser, origin, url, view, out) {
  const { width, height, touch } = viewportOf(view.viewport)
  const context = await openContext(browser, origin, {
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: SCHEME,
    reducedMotion: "no-preference",
    ...(touch && { isMobile: true, hasTouch: true }),
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(LOAD_MS)
    const response = await page.goto(url, { waitUntil: "load", timeout: LOAD_MS })
    if (response === null || !response.ok()) throw new Error(`the page answered ${response?.status() ?? "nothing"}`)
    await page.evaluate(settleIn, true)
    await walk(page, height)
    const total = await page.evaluate(heightIn)
    const names = []
    for (const [at, { y, height: sliceHeight }] of slicesOf(total).entries()) {
      const name = `${view.name}-${at + 1}.png`
      await page.screenshot({
        path: join(out, name),
        fullPage: true,
        clip: { x: 0, y, width, height: sliceHeight },
        scale: "css",
      })
      names.push(name)
    }
    return { names, cut: total > MOST_SLICES * SLICE_HEIGHT }
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * Pictures `page` of `directory` into `out` as `<view>-<n>.png`, from the top down: `{ files, cut }`, `files` the
 * names in order and `cut` whether a view was taller than its pictures show, or `{ notRun: reason }`.
 *
 * `browser` is the `browser` of what `openBrowser` gives. Each view opens its own context, with every request to
 * another origin than the served one stopped. The directory is served for the call only, and nothing in it is
 * written or removed.
 */
export async function shotsOf(browser, directory, page, out) {
  if (!browser) return { notRun: NO_BROWSER }
  mkdirSync(out, { recursive: true })
  try {
    return await serving(directory, async (address) => {
      const files = []
      let cut = false
      for (const view of SHOT_VIEWS) {
        const shot = await shotView(browser, new URL(address).origin, `${address}${page}`, view, out)
        files.push(...shot.names)
        cut = cut || shot.cut
      }
      return { files, cut }
    })
  } catch (error) {
    return { notRun: firstLine(error.message ?? String(error)) }
  }
}
