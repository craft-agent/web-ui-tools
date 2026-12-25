import { sameAddress } from "../core/page/address"
import { endpointOf, type Endpoint } from "../core/page/endpoint"
import { ruleHolds, type HostRule } from "../core/page/hosts"
import { ERROR_STATUS, replyText, type DriverLoadReply } from "../core/page/protocol"
import { attempt, errorLine } from "./failure"
import type { BrowserContext, Page, PageRequest } from "./library"
import type { Refused } from "./proxy"

/** The kind a WebSocket is remembered under, since the page's events give no resource type for one. */
const WEBSOCKET_KIND = "websocket"
/** The text of a failed request whose failure the library does not describe. */
const UNKNOWN_FAILURE = "failed"
/** The failure text of a request that the page or the browser cancelled, which is no failed request. */
const ABORTED_FAILURE = "net::ERR_ABORTED"
/** The only console message type the reply keeps. */
const CONSOLE_ERROR = "error"

/** A navigation of the main frame to another document. */
export type Navigation = {
  /** The address of its first request, before any redirect; of a document that came with no request, the address it has. */
  url: string
  /** Whether that is the address the page was at when the navigation started: the page loads its address again. */
  again: boolean
  /** How many entries of each kind the watch held when the navigation started, and the hosts refused by then. */
  held: {
    console: number
    pageErrors: number
    httpFailures: number
    failedRequests: number
    /** In the proxy's order, each with the kinds of request seen until then. */
    blocked: (Refused & { kinds: string[] })[]
  }
  /** Whether it is the first navigation that came with a request: the one the loader itself made. */
  own: boolean
  /**
   * The error its request failed with and the address that failed, once it has failed for another reason than an abort,
   * and whether its document had arrived by then (`cut`). A document that had arrived is cut short and never loads;
   * where none had, the browser's own error page takes the document's place.
   */
  failure: { url: string; error: string; cut: boolean } | undefined
  /**
   * The address that answered its latest request, and the status, once it was answered. From the document's arrival the
   * address is the one the page is at then, which carries the fragment a request leaves out and is the one the
   * browser's console names the document by.
   */
  answer: { url: string; status: number } | undefined
}

/** A failed request, as the reply carries it. */
type FailedRequest = DriverLoadReply["failed_requests"][number]

/** What the watch keeps of a listed navigation, to tell how far it has come. */
type Course = {
  navigation: Navigation
  /** Its first request, or the one its latest redirect made; none for a document that came with no request. */
  lastRequest: PageRequest | undefined
  /** Whether that request has been answered, so a change of the page's address may be its document's arrival. */
  answered: boolean
  /**
   * Whether its document has arrived, or the error page, so that an abort of the request takes nothing back; also once
   * the request failed for another reason, whether or not either is there yet.
   */
  arrived: boolean
  /** Whether that request has ended, so a `load` may be of the document it brought, or of the error page. */
  ended: boolean
  /** Whether its document has loaded, or that of a later one has, which took its place so that it never will. */
  loaded: boolean
  /** The entry its failed request made among the watch's failed requests, when it made one. */
  failedRequest?: FailedRequest
}

/** Whether two addresses are one without regard to their fragments. */
function sameBeforeFragment(one: string, other: string): boolean {
  const cut = (address: string) => address.replace(/#.*/s, "")
  return sameAddress(cut(one), cut(other))
}

/** A wait on the navigations listed after the first `over` that has not settled yet. */
type ListedWait = {
  over: number
  /** Whether what is listed after them now settles the wait. */
  holds: (later: Course[]) => boolean
  /** Settles it with what it gives of them. */
  settle: (later: Course[]) => void
}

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
  /**
   * The navigations of the main frame to another document, in the order they started, without those the page took
   * back: aborted before their document arrived, since a later abort only cuts its body. A document that came with no
   * request is listed before those whose request has not ended, since they are still on their way and the last of them
   * stays under way.
   */
  navigations: Navigation[]
  /** The one of them that is under way: the last, until the document it goes to has loaded. */
  underWay: Navigation | undefined
  /** The kinds of request that were made to a host and port outside the rule, sorted and without repeats. */
  kindsOf(host: string, port: number): string[]
  /**
   * Settles with the last navigation listed once it has failed, at once when it already has; never while that one has
   * not. A failed navigation that becomes the last one, as a later one is taken back, settles it too.
   */
  onceFailed(): Promise<Navigation>
  /**
   * Settles with the first navigation listed after the first `over`, once one is listed, at once when one already
   * is; never while none is. The page may still take that navigation back.
   */
  onceListed(over: number): Promise<Navigation>
  /** Settles once no navigation is listed after the first `over`, at once when none is; never while one is. */
  onceNoneListed(over: number): Promise<void>
  /**
   * Settles with the first navigation listed after the first `over` once the page can no longer take one of them
   * back: its document has arrived or has loaded, or its request has failed for another reason than an abort. At once
   * when that already holds; never while it does not.
   */
  onceArrived(over: number): Promise<Navigation>
  /**
   * The entry of `failedRequests` that the failure of the navigation's request made, the object itself; nothing when it
   * made none, as the navigation did not fail or its request went outside the rule.
   */
  failedRequestOf(navigation: Navigation): FailedRequest | undefined
}

function keyOf({ host, port }: Endpoint): string {
  return `${port} ${host}`
}

/** The refused hosts, each with the kinds of request the watch has seen for it so far. */
export function withKinds(watch: Pick<Watch, "kindsOf">, refused: readonly Refused[]): Navigation["held"]["blocked"] {
  return refused.map((entry) => ({ ...entry, kinds: watch.kindsOf(entry.host, entry.port) }))
}

/** Starts listening to the page and its context; call it before the page is navigated. */
export function watchPage(
  page: Page,
  context: BrowserContext,
  rule: HostRule,
  refusedSoFar: () => readonly Refused[],
): Watch {
  const outside = new Map<string, Set<string>>()
  const watch: Watch = {
    console: [],
    pageErrors: [],
    httpFailures: [],
    failedRequests: [],
    dismissed: { dialogs: 0, downloads: 0, popups: 0 },
    outsideNavigation: undefined,
    navigations: [],
    underWay: undefined,
    kindsOf: (host, port) => [...(outside.get(keyOf({ host, port })) ?? [])].sort(),
    onceFailed: () =>
      new Promise((resolve) => {
        failureWaits.push(resolve)
        tellFailed()
      }),
    onceListed: (over) => waitListed(over, (later) => later.length > 0, firstOf),
    onceNoneListed: (over) =>
      waitListed(
        over,
        (later) => later.length === 0,
        () => undefined,
      ),
    onceArrived: (over) => waitListed(over, (later) => later.some(({ arrived, loaded }) => arrived || loaded), firstOf),
    failedRequestOf: (navigation) => courses.find((course) => course.navigation === navigation)?.failedRequest,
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
  /** The listed navigations with how far each has come, in the order of `watch.navigations`. */
  const courses: Course[] = []
  /** Whether a navigation has come with a request, one since taken back included. */
  let requested = false
  /** Gives the watch the list and the one under way; call it after the list or a `loaded` changed. */
  const publish = () => {
    watch.navigations = courses.map(({ navigation }) => navigation)
    const last = courses.at(-1)
    watch.underWay = last?.loaded === false ? last.navigation : undefined
  }
  const courseOf = (request: PageRequest) => courses.find(({ lastRequest }) => lastRequest === request)
  /** What settles each wait for a failed navigation that has not settled yet. */
  const failureWaits: ((failed: Navigation) => void)[] = []
  /** Settles those waits when the last navigation listed has failed; call it after a failure or a removal. */
  const tellFailed = () => {
    const last = courses.at(-1)?.navigation
    if (last?.failure === undefined) return
    for (const settle of failureWaits.splice(0)) settle(last)
  }
  /** The waits on the listed navigations that have not settled yet. */
  const listedWaits: ListedWait[] = []
  /** Settles those waits that now hold; call it after the list, an `arrived` or a `loaded` changed. */
  const tellListed = () => {
    for (const wait of listedWaits.splice(0)) {
      const later = courses.slice(wait.over)
      if (wait.holds(later)) wait.settle(later)
      else listedWaits.push(wait)
    }
  }
  const waitListed = <T>(over: number, holds: ListedWait["holds"], given: (later: Course[]) => T) =>
    new Promise<T>((resolve) => {
      listedWaits.push({ over, holds, settle: (later) => resolve(given(later)) })
      tellListed()
    })
  const firstOf = (later: Course[]) => later[0]!.navigation
  /** How many entries of each kind the watch holds now, and the hosts refused until now. */
  const heldNow = (): Navigation["held"] => ({
    console: watch.console.length,
    pageErrors: watch.pageErrors.length,
    httpFailures: watch.httpFailures.length,
    failedRequests: watch.failedRequests.length,
    blocked: withKinds(watch, refusedSoFar()),
  })
  /** Takes a request of a navigation of the main frame: a redirect of a listed one, or the start of another. */
  const goesOn = (request: PageRequest) => {
    const from = request.redirectedFrom()
    const redirected = from === null ? undefined : courseOf(from)
    if (redirected !== undefined) {
      redirected.lastRequest = request
      redirected.answered = false
      redirected.ended = false
      redirected.navigation.answer = undefined
      return
    }
    const navigation: Navigation = {
      url: request.url(),
      again: sameBeforeFragment(page.url(), request.url()),
      held: heldNow(),
      own: !requested,
      failure: undefined,
      answer: undefined,
    }
    requested = true
    courses.push({ navigation, lastRequest: request, answered: false, arrived: false, ended: false, loaded: false })
    publish()
    tellListed()
  }
  /** Lists a document that came with no request, before the navigations still on their way, which it does not end. */
  const listUnrequested = (): Course => {
    let at = courses.length
    while (courses[at - 1]?.ended === false) at -= 1
    const navigation: Navigation = {
      url: page.url(),
      again: false,
      held: heldNow(),
      own: false,
      failure: undefined,
      answer: undefined,
    }
    const course = { navigation, lastRequest: undefined, answered: false, arrived: true, ended: true, loaded: false }
    courses.splice(at, 0, course)
    return course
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
    if (isMainNavigation(request)) goesOn(request)
  })
  page.on("requestfinished", (request) => {
    const course = courseOf(request)
    if (course !== undefined) course.ended = true
  })
  page.on("load", () => {
    const waiting = [...courses].reverse().find(({ ended, loaded }) => ended && !loaded)
    // A failed request has ended at once, so the load of the document before it may have been taken for it. This one
    // is then its error page's, which is no document of the page's own to list.
    if (waiting === undefined && courses.at(-1)?.navigation.failure !== undefined) return
    const brought = waiting ?? listUnrequested()
    // The documents of the navigations before it are gone, since a later one took their place.
    for (const course of courses.slice(0, courses.indexOf(brought) + 1)) course.loaded = true
    publish()
    tellListed()
  })
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return
    // The address tells which answered one arrived; the old document may have changed its own, which is no arrival.
    const course = [...courses]
      .reverse()
      .find(
        ({ answered, arrived, lastRequest }) =>
          answered && !arrived && lastRequest !== undefined && sameBeforeFragment(page.url(), lastRequest.url()),
      )
    if (course === undefined) return
    course.arrived = true
    const { answer } = course.navigation
    if (answer !== undefined) course.navigation.answer = { ...answer, url: page.url() }
    tellListed()
  })
  page.on("requestfailed", (request) => {
    const error = request.failure()?.errorText ?? UNKNOWN_FAILURE
    const course = courseOf(request)
    if (course !== undefined) {
      if (error === ABORTED_FAILURE && !course.arrived) {
        courses.splice(courses.indexOf(course), 1)
        publish()
      } else {
        // The document is there with its body cut, or the browser's error page takes its place.
        if (error !== ABORTED_FAILURE) course.navigation.failure = { url: request.url(), error, cut: course.arrived }
        course.arrived = true
        course.ended = true
      }
    }
    if (!note(request, error === ABORTED_FAILURE) && error !== ABORTED_FAILURE) {
      const entry = {
        url: replyText(request.url()),
        error: replyText(error),
        kind: replyText(request.resourceType()),
      }
      watch.failedRequests.push(entry)
      if (course !== undefined) course.failedRequest = entry
    }
    tellFailed()
    tellListed()
  })
  page.on("response", (response) => {
    const request = response.request()
    const course = courseOf(request)
    if (course !== undefined) {
      course.answered = true
      course.navigation.answer = { url: response.url(), status: response.status() }
    }
    // The answer of a document of the page itself is no subresource's: it is the load's status, or its navigation's.
    if (response.status() < ERROR_STATUS || isMainNavigation(request)) return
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
