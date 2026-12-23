import { endpointOf, type Endpoint } from "../core/page/endpoint"
import { ruleHolds, type HostRule } from "../core/page/hosts"
import { replyText, type DriverLoadReply } from "../core/page/protocol"
import { attempt, errorLine } from "./failure"
import type { BrowserContext, Page, PageRequest } from "./library"

/** The kind a WebSocket is remembered under, since the page's events give no resource type for one. */
const WEBSOCKET_KIND = "websocket"
/** The text of a failed request whose failure the library does not describe. */
const UNKNOWN_FAILURE = "failed"
/** The failure text of a request that the page or the browser cancelled, which is no failed request. */
const ABORTED_FAILURE = "net::ERR_ABORTED"
/** The only console message type the reply keeps. */
const CONSOLE_ERROR = "error"

/** What a page showed while it loaded, kept as the reply will carry it, before the entries are bounded. */
export type Watch = {
  /** The messages of type `error` only: no check uses another, and logging must not push an error out of the reply. */
  console: DriverLoadReply["console"]
  pageErrors: DriverLoadReply["page_errors"]
  httpFailures: DriverLoadReply["http_failures"]
  failedRequests: DriverLoadReply["failed_requests"]
  dismissed: DriverLoadReply["dismissed"]
  /**
   * The host of the last navigation of the main frame that went outside the rule, failed or still pending; none once
   * the page took that navigation back.
   */
  outsideNavigation: string | undefined
  /** The kinds of request that were made to a host and port outside the rule, sorted and without repeats. */
  kindsOf(host: string, port: number): string[]
}

function keyOf({ host, port }: Endpoint): string {
  return `${port} ${host}`
}

/** Starts listening to the page and its context; call it before the page is navigated. */
export function watchPage(page: Page, context: BrowserContext, rule: HostRule): Watch {
  const outside = new Map<string, Set<string>>()
  const watch: Watch = {
    console: [],
    pageErrors: [],
    httpFailures: [],
    failedRequests: [],
    dismissed: { dialogs: 0, downloads: 0, popups: 0 },
    outsideNavigation: undefined,
    kindsOf: (host, port) => [...(outside.get(keyOf({ host, port })) ?? [])].sort(),
  }

  /** Remembers a request to a host outside the rule under its kind; the endpoint when it is outside, else `undefined`. */
  const remember = (url: string, kind: string): Endpoint | undefined => {
    const target = endpointOf(url)
    if (target === undefined || ruleHolds(rule, target.host)) return undefined
    const key = keyOf(target)
    const kinds = outside.get(key) ?? new Set<string>()
    kinds.add(kind)
    outside.set(key, kinds)
    return target
  }
  const isMainNavigation = (request: PageRequest) =>
    request.isNavigationRequest() && request.frame() === page.mainFrame()
  /** The navigation `outsideNavigation` names, kept to tell when the page takes that one back. */
  let leaving: PageRequest | undefined
  /**
   * Whether the request went outside the rule; a navigation of the main frame that did is kept for the load's outcome.
   * One the page took back or replaced with another (`cancelled`) went nowhere: it is not kept, and it no longer
   * counts when it is the one that was.
   */
  const note = (request: PageRequest, cancelled = false): boolean => {
    const target = remember(request.url(), request.resourceType())
    if (target === undefined || !isMainNavigation(request)) return target !== undefined
    if (!cancelled) {
      leaving = request
      watch.outsideNavigation = target.host
    } else if (request === leaving) {
      leaving = undefined
      watch.outsideNavigation = undefined
    }
    return true
  }

  page.on("console", (message) => {
    if (message.type() !== CONSOLE_ERROR) return
    watch.console.push({
      type: CONSOLE_ERROR,
      text: replyText(message.text()),
      url: replyText(message.location().url) || null,
    })
  })
  page.on("pageerror", (error) => {
    watch.pageErrors.push(replyText(errorLine(error)))
  })
  page.on("request", (request) => {
    note(request)
  })
  page.on("requestfailed", (request) => {
    const error = request.failure()?.errorText ?? UNKNOWN_FAILURE
    if (note(request, error === ABORTED_FAILURE)) return
    if (error === ABORTED_FAILURE) return
    watch.failedRequests.push({
      url: replyText(request.url()),
      error: replyText(error),
      kind: replyText(request.resourceType()),
    })
  })
  page.on("response", (response) => {
    const request = response.request()
    // The status of the page's own document is the load's status.
    if (response.status() < 400 || isMainNavigation(request)) return
    watch.httpFailures.push({
      url: replyText(response.url()),
      status: response.status(),
      kind: replyText(request.resourceType()),
    })
  })
  page.on("websocket", (socket) => {
    remember(socket.url(), WEBSOCKET_KIND)
  })
  page.on("dialog", (dialog) => {
    watch.dismissed.dialogs += 1
    void attempt(() => dialog.dismiss())
  })
  page.on("download", () => {
    watch.dismissed.downloads += 1
  })
  context.on("page", (opened) => {
    if (opened === page) return
    watch.dismissed.popups += 1
    void attempt(() => opened.close())
  })
  return watch
}
