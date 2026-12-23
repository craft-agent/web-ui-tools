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
import { awaitReady, timeoutOf, warmUp } from "./ready"
import { runStep } from "./steps"
import { watchPage, withKinds, type Navigation, type Watch } from "./watch"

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
const RELOADED = "The page loaded its address again while it was read."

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
  /** What the reply keeps of what the page showed and of the hosts refused; everything when absent. */
  upTo: Navigation["held"] | undefined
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
 * The first navigation that was under way when the reading began or started since, which is the one past the `over`
 * that were over then; nothing when the page stayed.
 */
function wentOn(watch: Watch, over: number): Navigation | undefined {
  return watch.navigations[over]
}

/**
 * Remembers the last navigation listed now and whether one is under way; what it gives says whether the page was on
 * its way then, is now, or went on in between.
 */
function goneOnFrom(watch: Watch): () => boolean {
  const last = watch.navigations.at(-1)
  const pending = watch.underWay !== undefined
  return () => pending || watch.underWay !== undefined || watch.navigations.at(-1) !== last
}

/** The verdict of a load whose page went on to another document while it was read. */
function navigatedVerdict(navigation: Navigation): Verdict {
  return {
    outcome: "navigated",
    detail: navigation.again ? RELOADED : `The page went on to ${navigation.url} while it was read.`,
  }
}

/**
 * The address the page is at, when it is not the one asked for; nothing when the navigation never returned, when the
 * page is blocked and so at no address a caller could ask for, or when it went on while it was read, which its detail
 * says.
 */
function redirectedTo(page: Page, load: DriverLoad, progress: Progress): string | null {
  const { outcome } = progress.verdict
  if (progress.finalUrl === null || outcome === "redirect_blocked" || outcome === "navigated") return null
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
 * A page that goes to a host outside the rule by itself before its last step ended is `redirect_blocked`; else one
 * that goes on to another document while it is read, from the warm-up until its last step has ended, is `navigated`.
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
    upTo: undefined,
  }
  /** How many navigations were over when the reading began; one listed after them took the page from what is read. */
  let over = 0
  if (progress.verdict.outcome === "loaded") {
    const timeLeft = () => Math.max(0, readyBy - env.now())
    const { ready, selectorFound } = await awaitReady(page, load, timeLeft, () => goneOnFrom(watch))
    progress.ready = ready
    if (!selectorFound) {
      progress.verdict = { outcome: "load_failed", detail: SELECTOR_MISSING }
    } else {
      over = watch.navigations.length - (watch.underWay === undefined ? 0 : 1)
      // A warm-up of a page that is on its way could only wait for that navigation.
      if (load.warm_up && watch.underWay === undefined) ready.warmed = await warmUp(page, timeLeft)
    }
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
      if (watch.outsideNavigation !== undefined || wentOn(watch, over) !== undefined) break
      progress.steps.push(
        env.now() >= env.deadline ? { ok: false, kind: step.kind, error: TIME_UP } : await runStep(stepEnv, step),
      )
    }
    const went = wentOn(watch, over)
    const stopped = leftVerdict(watch) ?? (went && navigatedVerdict(went))
    if (stopped !== undefined) {
      // No step's result is kept: a step may have read another document than the one that got ready.
      progress.verdict = stopped
      progress.steps = []
      if (stopped.outcome === "navigated") progress.upTo = went?.held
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
  const blocked = progress.upTo?.blocked ?? withKinds(watch, refused)
  return {
    id: replyText(load.id),
    ...verdict,
    status: progress.status,
    final_url: progress.finalUrl === null ? null : replyText(progress.finalUrl),
    redirects: keep("redirects", progress.redirects.map(replyText)),
    redirected_to: progress.redirectedTo === null ? null : replyText(progress.redirectedTo),
    ready: progress.ready,
    console: keep("console", watch.console.slice(0, progress.upTo?.console)),
    page_errors: keep("page_errors", watch.pageErrors.slice(0, progress.upTo?.pageErrors)),
    http_failures: keep("http_failures", watch.httpFailures.slice(0, progress.upTo?.httpFailures)),
    failed_requests: keep("failed_requests", watch.failedRequests.slice(0, progress.upTo?.failedRequests)),
    blocked: keep(
      "blocked",
      blocked.map(({ host, port, count, kinds }) => ({
        host: replyText(host),
        port,
        count,
        kinds: kinds.slice(0, MAX_KINDS).map(replyText),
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
