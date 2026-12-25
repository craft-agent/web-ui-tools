import { sameAddress } from "../core/page/address"
import type { HostRule } from "../core/page/hosts"
import {
  ERROR_STATUS,
  MAX_KINDS,
  replyEntries,
  replyText,
  type DriverLoad,
  type DriverLoadReply,
  type DriverStepResult,
} from "../core/page/protocol"
import { TIME_UP, allowance, attempt, errorLine, isTimeoutError, withTimeout } from "./failure"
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
/**
 * How a load ended; a load that did not load says why. `took` is the navigation that took the page from what the load
 * would have read, when one did: the reply then keeps what the page showed until it started, and names no address
 * the load ended at. `failedOwn` is the loader's own navigation when the detail says its failure: the reply then does
 * not list its failed request again.
 */
type Verdict =
  | { outcome: "loaded" }
  | { outcome: Exclude<Outcome, "loaded">; detail: string; took?: Navigation; failedOwn?: Navigation }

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
  /** The HTTP errors of the documents the page went on to by itself. */
  wentOnStatuses: DriverLoadReply["went_on_statuses"]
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
    went_on_statuses: [],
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

/**
 * Follows the navigations that take a page from what is read, those listed after the `over` that were over when the
 * reading began, from the moment the reading begins. `gone` settles with the first of them once the page can no longer
 * take one back, or once the page has been on its way, with one of them listed, for `patienceMs` in all, and is then.
 * `stays` waits while one is listed, for `ms` milliseconds at most, and gives the navigation `gone` settled with, once
 * it has, or nothing: once none is listed, or once the time is over with one still listed. `stop` ends the following
 * for good.
 */
function goneFrom(
  watch: Watch,
  over: number,
  patienceMs: number,
): {
  gone: Promise<Navigation>
  stays: (ms: number) => Promise<Navigation | undefined>
  stop: () => void
} {
  let stopped = false
  /** What `gone` settled with, so that `stays` gives it whichever of its waits ends first. */
  let went: Navigation | undefined
  const onItsWay = allowance(patienceMs)
  /** Lets the allowance run while the page is on its way. */
  const follow = async () => {
    while (!stopped) {
      await watch.onceListed(over)
      if (!stopped) onItsWay.run()
      await watch.onceNoneListed(over)
      onItsWay.hold()
    }
  }
  const gone = new Promise<Navigation>((resolve) => {
    const settle = (navigation: Navigation | undefined) => {
      if (stopped || navigation === undefined) return
      went ??= navigation
      resolve(went)
    }
    void watch.onceArrived(over).then(settle)
    void onItsWay.over.then(() => settle(wentOn(watch, over)))
  })
  void follow()
  /**
   * Settles once the page has gone, or none of them is listed. It looks again each time none was listed, since
   * another may be listed by the time that is heard of.
   */
  const decided = async () => {
    while (went === undefined && wentOn(watch, over) !== undefined) {
      await Promise.race([gone, watch.onceNoneListed(over)])
    }
  }
  const stays = async (ms: number) => {
    // Time that runs out is no failure: the navigation is then still listed.
    await attempt(() => withTimeout(decided, ms))
    return went
  }
  const stop = () => {
    stopped = true
    onItsWay.hold()
  }
  return { gone, stays, stop }
}

/** The verdict of a load whose page went on to another document while it was read. */
function navigatedVerdict(navigation: Navigation): Verdict {
  return {
    outcome: "navigated",
    detail: navigation.again ? RELOADED : `The page went on to ${navigation.url} while it was read.`,
    took: navigation,
  }
}

/**
 * The last navigation listed, or the last of the first `listed`, the loader's own or one the page made by itself, when
 * its request has failed; nothing when it has not, as of a page that went on to a document that loaded or is still on
 * its way.
 */
function lastFailed(watch: Watch, listed: number = watch.navigations.length): Navigation | undefined {
  const last = watch.navigations[listed - 1]
  return last?.failure === undefined ? undefined : last
}

/**
 * The verdict of a load whose page is at an address that did not load, its own or one it went on to. The error comes
 * before the addresses, so that a long address does not push it out of what a report keeps: the address that failed,
 * then the one the page went to when a redirect led from it.
 */
function failedVerdict(navigation: Navigation): Verdict {
  const { url, error } = navigation.failure!
  const from = sameAddress(url, navigation.url) ? "" : `, reached from ${navigation.url}`
  const failure = `${error} at ${url}${from}`
  // Nothing took the page from its own document, so the reply keeps everything the page showed.
  if (navigation.own) {
    return { outcome: "load_failed", detail: `The page did not load: ${failure}`, failedOwn: navigation }
  }
  return {
    outcome: "load_failed",
    detail: `The page went on to an address that did not load: ${failure}`,
    took: navigation,
  }
}

/**
 * The verdict of a load whose page the navigation took from what was read, once the page was ready. One whose request
 * failed before its document arrived brought none, and the browser's error page takes its place: the page went on to
 * an address that did not load, as when that is known as the page is ready. Any other took the page to another
 * document, cut short since or not, or was still on its way when the page was left for it.
 */
function tookVerdict(navigation: Navigation): Verdict {
  return navigation.failure?.cut === false ? failedVerdict(navigation) : navigatedVerdict(navigation)
}

/** The navigation that took the page from what the load would have read, when one did. */
function tookOf(verdict: Verdict): Navigation | undefined {
  return verdict.outcome === "loaded" ? undefined : verdict.took
}

/**
 * The address the page is at, when it is not the one asked for; nothing when the navigation never returned, when the
 * page is blocked and so at no address a caller could ask for, or when a navigation took it from what would have been
 * read, which the detail says.
 */
function redirectedTo(page: Page, load: DriverLoad, progress: Progress): string | null {
  const { verdict } = progress
  if (progress.finalUrl === null || verdict.outcome === "redirect_blocked" || tookOf(verdict) !== undefined) return null
  const url = page.url()
  return sameAddress(load.url, url) ? null : url
}

/**
 * The HTTP errors of the documents the page went on to by itself, each with the address that answered, in the order
 * they are listed; only those listed before the navigation that took the page, when one did.
 */
function wentOnStatuses(watch: Watch, took: Navigation | undefined): Progress["wentOnStatuses"] {
  const end = took === undefined ? -1 : watch.navigations.indexOf(took)
  return watch.navigations
    .slice(0, end === -1 ? undefined : end)
    .flatMap(({ own, failure, answer }) =>
      !own && failure === undefined && answer !== undefined && answer.status >= ERROR_STATUS ? [answer] : [],
    )
}

/** The loader's own navigation, once the browser has told of it. */
function ownNavigation(watch: Watch): Navigation | undefined {
  return watch.navigations.find(({ own }) => own)
}

/** How the load's navigation went, as far as the navigation itself tells. */
type Arrival = Pick<Progress, "verdict" | "status" | "finalUrl" | "redirects">

/** How it went when the navigation `failed` ended the wait for the load's own. */
function failedArrival(watch: Watch, failed: Navigation): Arrival {
  const own = ownNavigation(watch)
  return {
    verdict: leftVerdict(watch) ?? failedVerdict(failed),
    // A document that did not load is told of by its failure, not by its status, as one the page went on to is.
    status: own?.failure === undefined ? (own?.answer?.status ?? null) : null,
    finalUrl: own?.answer?.url ?? null,
    redirects: [],
  }
}

/** Navigates the page, and says how that went; the page's events have told `watch` what was asked of the rule. */
async function navigate(page: Page, load: DriverLoad, watch: Watch, budget: number): Promise<Arrival> {
  const refusal = (verdict: Verdict) => ({ verdict, status: null, finalUrl: null, redirects: [] })
  let response: PageResponse | null
  try {
    const going = page.goto(load.url, { waitUntil: "load", timeout: timeoutOf(budget) })
    // The failure comes first, so that one already known wins; both are one `then` deep, which keeps that order. The
    // losing wait is abandoned: that for a document whose body failed, which never loads, ends as the context closes.
    const came = await Promise.race([
      watch.onceFailed().then((failed) => ({ failed })),
      going.then((response) => ({ response })),
    ])
    if ("failed" in came) return failedArrival(watch, came.failed)
    response = came.response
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
    // Where the load's own document arrived, since the page may be at another by now.
    finalUrl: ownNavigation(watch)?.answer?.url ?? page.url(),
    redirects: redirectsOf(response),
  }
}

/**
 * Loads the page, waits until it is ready and runs the load's steps; what went wrong is the outcome, never a throw.
 * A page that goes to a host outside the rule by itself before its last step ended is `redirect_blocked`; else one
 * that was at an address that did not load, its own or one it had gone on to, as it was to be read, is `load_failed`;
 * else one that goes on to another document while it is read, from the moment it is ready until its last step has
 * ended, is `navigated`, or `load_failed` as well when the request for that address fails before a document arrives.
 * A navigation that is under way then may still end with no other document, so the loader waits for it: as it looks,
 * which is when the page is ready, as each step is to start and when the last has ended, and with a step that is
 * running, since the browser holds what a step asks of the page until a navigation has ended. The page is left once
 * it can no longer take back its navigation, or once it has been on its way since it was ready for as long in all as
 * a page has to be ready, and is then; the load is then `navigated`, or `load_failed` when the request failed before
 * a document arrived. A page whose navigation ended with no other document is read.
 * The address the page is at is read last, once no step is left to read the page.
 */
async function drive(env: LoadEnv, load: DriverLoad, page: Page, watch: Watch): Promise<Progress> {
  const budget = Math.min(env.pageTimeoutMs, env.deadline - env.now())
  let readyBy = env.now() + budget
  const progress: Progress = {
    ...(await navigate(page, load, watch, budget)),
    redirectedTo: null,
    ready: { selector: null, quiet: false, warmed: false },
    steps: [],
    wentOnStatuses: [],
  }
  /** How many navigations were over when the reading began; one listed after them took the page from what is read. */
  let over = 0
  /**
   * The navigation that did not load, as known when the page is to be read: looked for here when the navigation did not
   * return a loaded page, else once the page is ready. A page that was on its way then from one that had failed, and
   * stayed there, has that one. A failure that comes later is none of it: the navigation the page is then left for
   * tells of such a failure.
   */
  let failed = progress.verdict.outcome === "loaded" ? undefined : lastFailed(watch)
  /** What follows the page from the moment it is read; none before that. */
  let leaving: ReturnType<typeof goneFrom> | undefined
  /** The navigation the page was left for, when one was. */
  let leftFor: Navigation | undefined
  /** Whether the run's time was up while the loader waited for the page it was about to read. */
  let timeUp = false
  const timeToRun = () => env.deadline - env.now()
  try {
    if (progress.verdict.outcome === "loaded") {
      const timeLeft = () => Math.max(0, Math.min(readyBy - env.now(), timeToRun()))
      const { ready, selectorFound } = await awaitReady(
        page,
        load,
        timeLeft,
        () => goneOnFrom(watch),
        () => watch.onceFailed(),
      )
      progress.ready = ready
      failed = lastFailed(watch)
      if (!selectorFound) {
        progress.verdict = { outcome: "load_failed", detail: SELECTOR_MISSING }
      } else {
        over = watch.navigations.length - (watch.underWay === undefined ? 0 : 1)
        leaving = goneFrom(watch, over, env.pageTimeoutMs)
        // A page that is on its way as it is ready is waited for before it is warmed up.
        if (failed === undefined && watch.outsideNavigation === undefined) {
          const since = env.now()
          // Looked for before the wait, so that a failure that comes during it is not taken for one known by now.
          const failedBefore = lastFailed(watch, over)
          leftFor = await leaving.stays(timeToRun())
          // That wait is none of the time the page has to be ready, which the warm-up has the rest of.
          readyBy += env.now() - since
          timeUp = leftFor === undefined && wentOn(watch, over) !== undefined
          // The navigation that ended may have started from an address that did not load, from a document that had
          // arrived and not loaded, or from the error page of one whose request failed during the wait: the page is
          // then where that one left it.
          if (leftFor === undefined && !timeUp) {
            failed = failedBefore
            if (failed === undefined) leftFor = watch.underWay ?? lastFailed(watch)
          }
        }
        // A warm-up of a page that is on its way could only wait for that navigation, and one of a page at an address
        // that did not load would scroll what took its place.
        if (load.warm_up && failed === undefined && leftFor === undefined && watch.underWay === undefined) {
          ready.warmed = await warmUp(page, timeLeft)
        }
      }
      // A page that left for a host outside the rule while it got ready is blocked, whatever else went wrong meanwhile.
      progress.verdict = leftVerdict(watch) ?? progress.verdict
    }
    if (failed !== undefined && progress.verdict.outcome !== "redirect_blocked")
      progress.verdict = failedVerdict(failed)
    if (progress.verdict.outcome !== "redirect_blocked" && (timeUp || env.now() >= env.deadline)) {
      progress.verdict = { outcome: "time_limit", detail: TIME_UP }
    }
    if (progress.verdict.outcome === "loaded" && leaving !== undefined) {
      const stepEnv = {
        page,
        scratchDir: env.scratchDir,
        sources: env.sources,
        remaining: timeToRun,
      }
      const left = () => leftFor !== undefined || watch.outsideNavigation !== undefined
      for (const step of load.steps) {
        if (left()) break
        // A navigation still listed after a look is one the run's time was up on, and the page is left for it.
        leftFor = (await leaving.stays(timeToRun())) ?? wentOn(watch, over)
        if (left()) break
        if (env.now() >= env.deadline) {
          progress.steps.push({ ok: false, kind: step.kind, error: TIME_UP })
          continue
        }
        // The step comes first, so that one that has ended wins; both are one `then` deep, which keeps that order.
        const came = await Promise.race([
          runStep(stepEnv, step).then((result) => ({ result })),
          leaving.gone.then((navigation) => ({ navigation })),
        ])
        if ("navigation" in came) {
          leftFor = came.navigation
          break
        }
        progress.steps.push(came.result)
      }
      if (!left()) leftFor = (await leaving.stays(timeToRun())) ?? wentOn(watch, over)
      const stopped = leftVerdict(watch) ?? (leftFor && tookVerdict(leftFor))
      if (stopped !== undefined) {
        // No step's result is kept: a step may have read another document than the one that got ready.
        progress.verdict = stopped
        progress.steps = []
      }
    }
  } finally {
    leaving?.stop()
  }
  // A page at an address that did not load is at none a caller could ask for, also when the time limit has replaced
  // that verdict.
  progress.redirectedTo = failed === undefined ? redirectedTo(page, load, progress) : null
  progress.wentOnStatuses = wentOnStatuses(watch, tookOf(progress.verdict))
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
  const held = tookOf(progress.verdict)?.held
  const blocked = held?.blocked ?? withKinds(watch, refused)
  const failedOwn = progress.verdict.outcome === "loaded" ? undefined : progress.verdict.failedOwn
  // The detail says this failure, so the list does not say it again.
  const said = failedOwn && watch.failedRequestOf(failedOwn)
  const failedRequests = watch.failedRequests.slice(0, held?.failedRequests).filter((entry) => entry !== said)
  return {
    id: replyText(load.id),
    ...verdict,
    status: progress.status,
    final_url: progress.finalUrl === null ? null : replyText(progress.finalUrl),
    redirects: keep("redirects", progress.redirects.map(replyText)),
    redirected_to: progress.redirectedTo === null ? null : replyText(progress.redirectedTo),
    went_on_statuses: keep(
      "went_on_statuses",
      progress.wentOnStatuses.map(({ url, status }) => ({ url: replyText(url), status })),
    ),
    ready: progress.ready,
    console: keep("console", watch.console.slice(0, held?.console)),
    page_errors: keep("page_errors", watch.pageErrors.slice(0, held?.pageErrors)),
    http_failures: keep("http_failures", watch.httpFailures.slice(0, held?.httpFailures)),
    failed_requests: keep("failed_requests", failedRequests),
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
