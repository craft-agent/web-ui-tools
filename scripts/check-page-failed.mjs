/** The lines of `check-page.mjs` for pages whose own document does not load. */
import { NO_ANSWER, REDIRECTS_NOWHERE, UNDECODED } from "./check-page-fixtures.mjs"
import { DESKTOP, findingsOf, has, only, reportOf, rulesOf } from "./check-page-call.mjs"
import { check } from "./check-shared.mjs"

/** Half the page's time of 30 seconds: a call that waited for a load that could not come took all of it. */
const LONG_BEFORE_MS = 15_000
/** How the detail of a page whose own document did not load begins. */
const DID_NOT_LOAD = "The page did not load: net::ERR_"

/** Prints the lines for a page asked for at an address that does not load, and for the waits such a page must not take. */
export async function checkFailedPages(dir, origin) {
  const asked = await reportOf(dir, origin, ["no-answer", "redirects-nowhere"], [DESKTOP])
  const unanswered = asked.not_run.filter((entry) => entry.page === "no-answer")
  const onUnanswered = findingsOf(asked, "no-answer")
  check(
    "a page asked for at an address that does not answer is load_failed with the error and the address, and page_failed is its one finding",
    unanswered.length === 1 &&
      unanswered[0].reason === "load_failed" &&
      unanswered[0].detail?.startsWith(DID_NOT_LOAD) === true &&
      unanswered[0].detail.endsWith(` at ${origin}${NO_ANSWER}`) &&
      only(rulesOf(onUnanswered), ["page_failed"]) &&
      has(
        onUnanswered,
        "page_failed",
        ({ excerpt, severity }) => severity === "fail" && excerpt === unanswered[0].detail,
      ) &&
      !asked.redirected.some(({ page }) => page === "no-answer"),
    JSON.stringify({ entries: unanswered, findings: onUnanswered, redirected: asked.redirected }),
  )
  const redirected = asked.not_run.filter((entry) => entry.page === "redirects-nowhere")
  const onRedirected = findingsOf(asked, "redirects-nowhere")
  check(
    "a page asked for at an address that redirects to one that does not answer names the address that failed, then the one asked for",
    redirected.length === 1 &&
      redirected[0].reason === "load_failed" &&
      redirected[0].detail?.startsWith(DID_NOT_LOAD) === true &&
      redirected[0].detail.endsWith(` at ${origin}${NO_ANSWER}, reached from ${origin}${REDIRECTS_NOWHERE}`) &&
      only(rulesOf(onRedirected), ["page_failed"]) &&
      has(
        onRedirected,
        "page_failed",
        ({ excerpt, severity }) => severity === "fail" && excerpt === redirected[0].detail,
      ) &&
      !asked.redirected.some(({ page }) => page === "redirects-nowhere"),
    JSON.stringify({ entries: redirected, findings: onRedirected, redirected: asked.redirected }),
  )

  const undecodedFrom = performance.now()
  const undecoded = await reportOf(dir, origin, ["undecoded"], [DESKTOP])
  const undecodedMs = Math.round(performance.now() - undecodedFrom)
  const notDecoded = undecoded.not_run.filter((entry) => entry.page === "undecoded")
  const onNotDecoded = findingsOf(undecoded, "undecoded")
  check(
    "a page whose body cannot be decoded is load_failed with that error and its address, long before the page's time is up",
    notDecoded.length === 1 &&
      notDecoded[0].reason === "load_failed" &&
      notDecoded[0].detail?.startsWith(DID_NOT_LOAD) === true &&
      notDecoded[0].detail.endsWith(` at ${origin}${UNDECODED}`) &&
      only(rulesOf(onNotDecoded), ["page_failed"]) &&
      undecodedMs < LONG_BEFORE_MS,
    JSON.stringify({ entries: notDecoded, findings: onNotDecoded, ms: undecodedMs }),
  )

  const movedFrom = performance.now()
  const moved = await reportOf(dir, origin, ["moved-nowhere"], [DESKTOP], { wait_for: "#arrived" })
  const movedMs = Math.round(performance.now() - movedFrom)
  const wentNowhere = moved.not_run.filter((entry) => entry.page === "moved-nowhere")
  check(
    "with wait_for, a page that goes on to an address that does not answer is load_failed with the error and the address, long before the page's time is up",
    wentNowhere.length === 1 &&
      wentNowhere[0].reason === "load_failed" &&
      wentNowhere[0].detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
      wentNowhere[0].detail.endsWith(` at ${origin}${NO_ANSWER}`) &&
      movedMs < LONG_BEFORE_MS,
    JSON.stringify({ entries: wentNowhere, ms: movedMs }),
  )
}
