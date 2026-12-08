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

/**
 * Waits for a page that has loaded to be ready, as the load asks: quiet, then its selector, then a warm-up; `left`
 * gives the milliseconds the page has. Returns what was reached, and whether the selector (when asked for) appeared.
 */
export async function awaitReady(
  page: Page,
  load: Pick<DriverLoad, "wait_for" | "warm_up">,
  left: () => number,
): Promise<{ ready: DriverLoadReply["ready"]; selectorFound: boolean }> {
  const ready: DriverLoadReply["ready"] = { selector: null, quiet: await settles(page, left), warmed: false }
  if (load.wait_for !== undefined) {
    try {
      await page.waitForSelector(load.wait_for, { state: "visible", timeout: timeoutOf(left()) })
      ready.selector = "found"
    } catch {
      ready.selector = "missing"
      return { ready, selectorFound: false }
    }
  }
  if (load.warm_up) {
    ready.warmed = await warmsUp(page, left)
    // Best effort: what the warm-up made the page ask for gets its time, and the result is not read.
    if (ready.warmed) await settles(page, left)
  }
  return { ready, selectorFound: true }
}
