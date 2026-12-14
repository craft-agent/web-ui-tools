import { openBrowser } from "./measure-act-plain.mjs"
import { pageOf } from "./measure-image-grid.mjs"

/** The size of the window the pages are laid out in, wide and tall enough for the largest block. */
const WINDOW = { width: 1600, height: 1200 }
/** The device scale of the screenshots: one pixel of the image for each pixel of the page. */
const DEVICE_SCALE = 1
/** The id of the block of a page, which is the image. */
const CARD = "#card"
/** How a request that is stopped is told to the page. */
const BLOCKED = "blockedbyclient"

/**
 * Opens the engine's browser, with one context and one page that takes no request from anywhere. Gives the browser's
 * `version`, `shoot(image)` for the PNG of an image of text, and `close()`. When the browser does not start, throws an
 * error with `notRun` set.
 */
export async function openShooter(engineDir) {
  const { browser, version } = await openBrowser(engineDir)
  try {
    const context = await browser.newContext({ viewport: WINDOW, deviceScaleFactor: DEVICE_SCALE })
    await context.route("**/*", (route) => route.abort(BLOCKED))
    const page = await context.newPage()
    return {
      version,
      async shoot(image) {
        await page.setContent(pageOf(image), { waitUntil: "load" })
        await page.evaluate(() => document.fonts.ready)
        return page.locator(CARD).screenshot({ type: "png", animations: "disabled", caret: "hide" })
      },
      close: () => browser.close().catch(() => {}),
    }
  } catch (error) {
    await browser.close().catch(() => {})
    throw error
  }
}
