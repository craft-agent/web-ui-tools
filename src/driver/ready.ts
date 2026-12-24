import type { DriverLoad, DriverLoadReply } from "../core/page/protocol"
import { withTimeout } from "./failure"
import type { Page } from "./library"

/** The most a wait for the page to be quiet takes: a page that never is must not use the whole budget. */
const QUIET_MS = 5_000
/** How far each scroll of the warm-up goes, as a part of the viewport's height. */
const WARM_UP_STEP_RATIO = 0.8
/** The shortest scroll of the warm-up in pixels, so a very short viewport still moves. */
const WARM_UP_MIN_STEP = 200
/** The time between two scrolls of the warm-up, which lets lazy content ask for what it needs. */
const WARM_UP_PAUSE_MS = 120
/** The most scrolls the warm-up makes, so an endless page ends. */
const WARM_UP_MAX_STEPS = 40

/**
 * Scrolls down the page a step at a time until the position stops changing, then back to the top. The scroll is
 * instant, so a page's `scroll-behavior` does not make a step look like no movement.
 */
const WARM_UP_EXPRESSION = `(async () => {
  const step = Math.max(${WARM_UP_MIN_STEP}, Math.round(window.innerHeight * ${WARM_UP_STEP_RATIO}))
  for (let index = 0; index < ${WARM_UP_MAX_STEPS}; index += 1) {
    const before = window.scrollY
    window.scrollBy({ top: step, left: 0, behavior: "instant" })
    await new Promise((resolve) => setTimeout(resolve, ${WARM_UP_PAUSE_MS}))
    if (window.scrollY === before) break
  }
  window.scrollTo({ top: 0, left: 0, behavior: "instant" })
})()`

/** The library's timeouts are in whole milliseconds and 0 means none, so a timeout is never less than 1. */
export function timeoutOf(ms: number): number {
  return Math.max(1, Math.floor(ms))
}

/** Whether the page's network went quiet within the time; running out of it is no failure. */
async function settles(page: Page, left: () => number): Promise<boolean> {
  try {
    await page.waitForLoadState("networkidle", { timeout: timeoutOf(Math.min(QUIET_MS, left())) })
    return true
  } catch {
    return false
  }
}

/** Whether the warm-up ran through within the time. */
async function warmsUp(page: Page, left: () => number): Promise<boolean> {
  try {
    await withTimeout(() => page.evaluate(WARM_UP_EXPRESSION), left())
    return true
  } catch {
    return false
  }
}

/** Scrolls down the page and back, and gives what that asked for its time; whether the scroll ran through in time. */
export async function warmUp(page: Page, left: () => number): Promise<boolean> {
  const warmed = await warmsUp(page, left)
  // Best effort: what the warm-up made the page ask for gets its time, and the result is not read.
  if (warmed) await settles(page, left)
  return warmed
}

/** Whether the selector appeared within the time, and before `failed` settled. */
async function appears(
  page: Page,
  selector: string,
  left: () => number,
  failed: () => Promise<unknown>,
): Promise<boolean> {
  const appearing = page.waitForSelector(selector, { state: "visible", timeout: timeoutOf(left()) })
  // The failure comes first, so that one already known wins; both are one `then` deep, which keeps that order. The
  // losing wait is abandoned: that for the selector ends as the context closes.
  return Promise.race([
    failed().then(() => false),
    appearing.then(
      () => true,
      () => false,
    ),
  ])
}

/**
 * Waits for a page that has loaded to be ready, as the load asks: quiet, then its selector; `left` gives the
 * milliseconds the page has. Returns what was reached, and whether the selector (when asked for) appeared. `since` is
 * called once the first wait for quiet has ended, and what it gives says whether the page went on after that. A
 * selector that appeared on a page that did is followed by a second wait for quiet, so `ready.quiet` says whether the
 * network of the page that is read went quiet. `failed` settles once the page is at an address that did not load: the
 * selector is then waited for no longer, and counts as missing.
 */
export async function awaitReady(
  page: Page,
  load: Pick<DriverLoad, "wait_for">,
  left: () => number,
  since: () => () => boolean,
  failed: () => Promise<unknown>,
): Promise<{ ready: DriverLoadReply["ready"]; selectorFound: boolean }> {
  const ready: DriverLoadReply["ready"] = { selector: null, quiet: await settles(page, left), warmed: false }
  const hasGoneOn = since()
  if (load.wait_for !== undefined) {
    if (!(await appears(page, load.wait_for, left, failed))) {
      ready.selector = "missing"
      return { ready, selectorFound: false }
    }
    ready.selector = "found"
    // The document the page went on to, which holds the selector, gets the wait the first one had.
    if (hasGoneOn()) ready.quiet = await settles(page, left)
  }
  return { ready, selectorFound: true }
}
