/** How long a page may take to load, in milliseconds. */
export const LOAD_MS = 30_000
/** The reason a probe or a picture is not run when the browser did not open. */
export const NO_BROWSER = "the browser did not open"

/** How a request that is stopped is told to the page. */
const BLOCKED = "blockedbyclient"

/**
 * Opens a context of `browser` with `options` and no service worker, which reaches the `origin` only: every request to
 * another origin is stopped. A context whose requests cannot be held is closed again, and the error is thrown.
 */
export async function openContext(browser, origin, options) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options })
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(BLOCKED),
    )
  } catch (error) {
    await context.close().catch(() => {})
    throw error
  }
  return context
}
