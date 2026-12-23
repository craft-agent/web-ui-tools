import { sameAddress } from "../core/page/address"
import type { HostRule } from "../core/page/hosts"
import {
  MAX_KINDS,
  replyEntries,
  replyText,
  type DriverLoad,
  type DriverLoadReply,
  type DriverStepResult,
} from "../core/page/protocol"
import { TIME_UP, attempt, errorLine, isTimeoutError } from "./failure"
import type { Browser, Page, PageResponse } from "./library"
import type { FilterProxy, Refused } from "./proxy"
import { awaitReady, timeoutOf } from "./ready"
import { runStep } from "./steps"
import { watchPage, type Watch } from "./watch"

/** What a load needs of the run it belongs to. */
export type LoadEnv = {
  browser: Browser
  proxy: FilterProxy
  rule: HostRule
  /** The directory a screenshot is written to; an absolute path. */
  scratchDir: string
  /** The scripts the request carries, by name, for the steps that name one. */
  sources: Readonly<Record<string, string>>
  /** The most a page may take to be ready, in milliseconds. */
  pageTimeoutMs: number
  /** The clock, in milliseconds. */
  now: () => number
  /** The moment the run's time is up, on that clock. */
  deadline: number
}

const SELECTOR_MISSING = "The selector did not appear within the page's time."

type Outcome = DriverLoadReply["outcome"]
/** How a load ended; a load that did not load says why. */
type Verdict = { outcome: "loaded" } | { outcome: Exclude<Outcome, "loaded">; detail: string }

/** What the load itself found out, before the page's events and the proxy's refusals are added. */
type Progress = {
  verdict: Verdict
  status: number | null
  finalUrl: string | null
  redirects: string[]
  /** The address the page ended at, when it is not the one asked for. */
  redirectedTo: string | null
  ready: DriverLoadReply["ready"]
  steps: DriverStepResult[]
}

/** The reply of a load that did not run, because the run's time was up before it could. */
export function timeUpReply(id: string): DriverLoadReply {
  return {
    id: replyText(id),
    outcome: "time_limit",
    detail: TIME_UP,
    status: null,
    final_url: null,
    redirects: [],
    redirected_to: null,
    ready: { selector: null, quiet: false, warmed: false },
    console: [],
    page_errors: [],
    http_failures: [],
    failed_requests: [],
    blocked: [],
    dismissed: { dialogs: 0, downloads: 0, popups: 0 },
    steps: [],
    cut: {},
  }
}

/** The URLs the response was redirected through, the first request's first, not counting the response's own. */
function redirectsOf(response: PageResponse | null): string[] {
  const urls: string[] = []
  for (let from = response?.request().redirectedFrom(); from; from = from.redirectedFrom()) urls.unshift(from.url())
  return urls
}

/**
 * The verdict of a load whose page went to a host outside the rule, by a redirect or by itself; nothing when it did
 * not.
 */
function leftVerdict(watch: Watch): Verdict | undefined {
  if (watch.outsideNavigation === undefined) return undefined
  return {
    outcome: "redirect_blocked",
    detail: `The page went to ${watch.outsideNavigation}, which is outside the allowed hosts.`,
  }
}

/**
 * The address the page is at, when it is not the one asked for; nothing when the navigation never returned, or when the
 * page is blocked and so at no address a caller could ask for.
 */
function redirectedTo(page: Page, load: DriverLoad, progress: Progress): string | null {
  if (progress.finalUrl === null || progress.verdict.outcome === "redirect_blocked") return null
  const url = page.url()
  return sameAddress(load.url, url) ? null : url
}

/** Navigates the page, and says how that went; the page's events have told `watch` what was asked of the rule. */
async function navigate(
  page: Page,
  load: DriverLoad,
  watch: Watch,
  budget: number,
): Promise<Pick<Progress, "verdict" | "status" | "finalUrl" | "redirects">> {
  const refusal = (verdict: Verdict) => ({ verdict, status: null, finalUrl: null, redirects: [] })
  let response: PageResponse | null
  try {
    response = await page.goto(load.url, { waitUntil: "load", timeout: timeoutOf(budget) })
  } catch (error) {
    const left = leftVerdict(watch)
    if (left !== undefined) return refusal(left)
    const detail = isTimeoutError(error)
      ? `The page was not ready within ${Math.ceil(budget / 1000)} s.`
      : errorLine(error)
    return refusal({ outcome: "load_failed", detail })
  }
  return {
    verdict: { outcome: "loaded" },
    status: response?.status() ?? null,
    finalUrl: page.url(),
    redirects: redirectsOf(response),
  }
}

/**
 * Loads the page, waits until it is ready and runs the load's steps; what went wrong is the outcome, never a throw.
 * A page that goes to a host outside the rule by itself before its last step ended is `redirect_blocked`.
 * The address the page is at is read last, once no step is left to read the page.
 */
async function drive(env: LoadEnv, load: DriverLoad, page: Page, watch: Watch): Promise<Progress> {
  const budget = Math.min(env.pageTimeoutMs, env.deadline - env.now())
  const readyBy = env.now() + budget
  const progress: Progress = {
    ...(await navigate(page, load, watch, budget)),
    redirectedTo: null,
    ready: { selector: null, quiet: false, warmed: false },
    steps: [],
  }
  if (progress.verdict.outcome === "loaded") {
    const { ready, selectorFound } = await awaitReady(page, load, () => Math.max(0, readyBy - env.now()))
    progress.ready = ready
    if (!selectorFound) progress.verdict = { outcome: "load_failed", detail: SELECTOR_MISSING }
    // A page that left for a host outside the rule while it got ready is blocked, whatever else went wrong meanwhile.
    progress.verdict = leftVerdict(watch) ?? progress.verdict
  }
  if (progress.verdict.outcome !== "redirect_blocked" && env.now() >= env.deadline) {
    progress.verdict = { outcome: "time_limit", detail: TIME_UP }
  }
  if (progress.verdict.outcome === "loaded") {
    const stepEnv = {
      page,
      scratchDir: env.scratchDir,
      sources: env.sources,
      remaining: () => env.deadline - env.now(),
    }
    for (const step of load.steps) {
      if (watch.outsideNavigation !== undefined) break
      progress.steps.push(
        env.now() >= env.deadline ? { ok: false, kind: step.kind, error: TIME_UP } : await runStep(stepEnv, step),
      )
    }
    const left = leftVerdict(watch)
    if (left !== undefined) {
      // No step's result is kept: a step may have read the document the stopped navigation left.
      progress.verdict = left
      progress.steps = []
    }
  }
  progress.redirectedTo = redirectedTo(page, load, progress)
  return progress
}

/** The reply, with every text cut and every list bounded, and what was left out counted. */
function replyOf(load: DriverLoad, progress: Progress, watch: Watch, refused: readonly Refused[]): DriverLoadReply {
  const cut: DriverLoadReply["cut"] = {}
  const keep = <T>(key: keyof DriverLoadReply["cut"], items: T[]): T[] => {
    const { kept, left } = replyEntries(items)
    if (left > 0) cut[key] = left
    return kept
  }
  const verdict =
    progress.verdict.outcome === "loaded"
      ? progress.verdict
      : { outcome: progress.verdict.outcome, detail: replyText(progress.verdict.detail) }
  return {
    id: replyText(load.id),
    ...verdict,
    status: progress.status,
    final_url: progress.finalUrl === null ? null : replyText(progress.finalUrl),
    redirects: keep("redirects", progress.redirects.map(replyText)),
    redirected_to: progress.redirectedTo === null ? null : replyText(progress.redirectedTo),
    ready: progress.ready,
    console: keep("console", watch.console),
    page_errors: keep("page_errors", watch.pageErrors),
    http_failures: keep("http_failures", watch.httpFailures),
    failed_requests: keep("failed_requests", watch.failedRequests),
    blocked: keep(
      "blocked",
      refused.map(({ host, port, count }) => ({
        host: replyText(host),
        port,
        count,
        kinds: watch.kindsOf(host, port).slice(0, MAX_KINDS).map(replyText),
      })),
    ),
    dismissed: watch.dismissed,
    steps: progress.steps,
    cut,
  }
}

/**
 * Runs one load in a context of its own: the navigation, the wait until the page is ready, the steps, and what the
 * page and the proxy showed meanwhile. A page that does not load is an outcome of the reply; only a failure of the
 * library itself throws.
 */
export async function runLoad(env: LoadEnv, load: DriverLoad): Promise<DriverLoadReply> {
  const context = await env.browser.newContext({
    viewport: { width: load.viewport.width, height: load.viewport.height },
    deviceScaleFactor: 1,
    colorScheme: load.color_scheme,
    reducedMotion: load.reduced_motion ? "reduce" : "no-preference",
    hasTouch: load.touch,
    isMobile: load.touch,
    acceptDownloads: false,
  })
  let progress: Progress
  let watch: Watch
  let refused: Refused[]
  try {
    const page = await context.newPage()
    watch = watchPage(page, context, env.rule, () => env.proxy.refusedSoFar())
    progress = await drive(env, load, page, watch)
  } finally {
    await attempt(() => context.close())
    // The refusals of this load are all in once its context is gone, and the next load starts from none.
    refused = env.proxy.takeRefused()
  }
  return replyOf(load, progress, watch, refused)
}
