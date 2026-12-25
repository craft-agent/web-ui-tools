import type { DriverLoad, DriverLoadReply, DriverStep } from "../core/page/protocol"
import {
  MAIN_FRAME,
  fakeLibrary,
  fakeRequest,
  fakeResponse,
  loadEnv,
  type Emission,
  type FakeOptions,
  type FakePage,
  type PageScript,
} from "./library.testing"
import type { PageRequest } from "./library"
import { runLoad, type LoadEnv } from "./load"
import { PAGE_URL as URL, driverLoad } from "./request.testing"
import { watchPage, type Watch } from "./watch"

/** Two addresses a page goes on to. */
export const NEXT = "http://localhost:3000/next"
export const LATER = "http://localhost:3000/later"
/** The detail of a load whose page went on to `NEXT`. */
export const WENT_ON = `The page went on to ${NEXT} while it was read.`
/** The error of a request whose connection was closed with no answer. */
export const RESET = "net::ERR_EMPTY_RESPONSE"
/** The detail of a load whose page went on to `NEXT`, which did not load for that reason. */
export const DID_NOT_LOAD = `The page went on to an address that did not load: ${RESET} at ${NEXT}`

/** A request of a navigation of the main frame. */
export const navigation = (url: string, init: Parameters<typeof fakeRequest>[1] = {}) =>
  fakeRequest(url, { navigation: true, kind: "document", ...init })
export const starts = (url: string): Emission => ({ event: "request", payload: navigation(url) })
export const loaded: Emission = { event: "load", payload: {} }
/** What the browser tells of one request: that it was made, answered, finished or failed. */
export const asks = (request: PageRequest): Emission => ({ event: "request", payload: request })
export const answers = (request: PageRequest, status = 200): Emission => ({
  event: "response",
  payload: fakeResponse(request.url(), status, request),
})
export const ends = (request: PageRequest): Emission => ({ event: "requestfinished", payload: request })
export const fails = (request: PageRequest): Emission => ({ event: "requestfailed", payload: request })
/** The main frame's change to the address, as when a document arrives there. */
export const arrives = (url: string): Emission => ({ event: "framenavigated", payload: MAIN_FRAME, url })

const ownRequest = navigation(URL)
/** The loader's own navigation, loaded: a script emits it first, so that the next navigation is the page's. */
export const OWN_LOAD: Emission[] = [
  { event: "request", payload: ownRequest },
  { event: "requestfinished", payload: ownRequest },
  loaded,
]

export const step: DriverStep = { kind: "evaluate", script: "() => 1" }

/** The environment of a load whose page stays on its way: a page's time short enough for a test to wait out. */
export const SHORT_PAGE_TIME: Partial<LoadEnv> = { pageTimeoutMs: 30 }

/** A navigation to `NEXT`: its request, what starts it and what ends the request, and one the page takes back. */
export const next = navigation(NEXT)
export const begins: Emission = { event: "request", payload: next }
export const finishes: Emission = { event: "requestfinished", payload: next }
export const took = navigation(NEXT, { error: "net::ERR_ABORTED" })
/** What the browser tells as the document of that navigation arrives: the request's answer, then the page there. */
export const arrivesThere: Emission[] = [answers(next), arrives(NEXT)]

/** A console error, an uncaught error, a failed response and a failed request, each naming when it was shown. */
export const shows = (when: string): Emission[] => [
  { event: "console", payload: { type: () => "error", text: () => when, location: () => ({ url: "" }) } },
  { event: "pageerror", payload: new Error(when) },
  { event: "response", payload: fakeResponse(`${URL}${when}.png`, 404) },
  { event: "requestfailed", payload: fakeRequest(`${URL}${when}.js`, { error: "net::ERR_FAILED" }) },
]

/** What a reply holds of what its page showed, and what it left out. */
export function keptOf(reply: DriverLoadReply) {
  return {
    console: reply.console.map(({ text }) => text),
    page_errors: reply.page_errors,
    http_failures: reply.http_failures.map(({ url }) => url),
    failed_requests: reply.failed_requests.map(({ url }) => url),
    cut: reply.cut,
  }
}

/** What `keptOf` gives of a page whose reply keeps only what it showed `before`. */
export const KEPT_BEFORE = {
  console: ["before"],
  page_errors: ["before"],
  http_failures: [`${URL}before.png`],
  failed_requests: [`${URL}before.js`],
  cut: {},
}

/** Runs one load of the URL on a fake library whose page does what the script says. */
export async function load(
  script: PageScript,
  overrides: Partial<DriverLoad> = {},
  env: Partial<LoadEnv> = {},
  options: Omit<FakeOptions, "scripts"> = {},
): Promise<{ reply: DriverLoadReply; page: FakePage }> {
  const fakes = fakeLibrary({ ...options, scripts: { [URL]: script } })
  const reply = await runLoad(loadEnv(fakes, env), driverLoad({ url: URL, ...overrides }))
  return { reply, page: fakes.browser.contexts[0].pages[0] }
}

/** Has the page emit some milliseconds from now, and gives the moment it did. */
export type EmitIn = (ms: number, emissions: Emission[]) => Promise<number>

/** Runs one load as `load` does, on a script that can also have its page emit later. */
export function loadEmittingLater(
  script: (emitIn: EmitIn) => PageScript,
  overrides: Partial<DriverLoad>,
  env: Partial<LoadEnv>,
) {
  const emitIn: EmitIn = (ms, emissions) =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve(performance.now())
        emitAll(fakes.browser.contexts[0].pages[0], emissions)
      }, ms)
    })
  const fakes = fakeLibrary({ scripts: { [URL]: script(emitIn) } })
  return runLoad(loadEnv(fakes, env), driverLoad({ url: URL, ...overrides }))
}

/** A watch on a fake page that is at the address, with the rule of a load's environment. */
export async function watched(
  address: string = URL,
  options: Pick<FakeOptions, "refusedSoFar"> = {},
): Promise<{ page: FakePage; watch: Watch }> {
  const fakes = fakeLibrary(options)
  const context = await fakes.browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
    hasTouch: false,
    isMobile: false,
    acceptDownloads: false,
  })
  await context.newPage()
  const page = fakes.browser.contexts[0].pages[0]
  const watch = watchPage(page, context, loadEnv(fakes).rule, () => fakes.proxy.refusedSoFar())
  await moveTo(page, address)
  return { page, watch }
}

/** Puts the page at the address, which emits nothing by itself. */
export async function moveTo(page: FakePage, address: string): Promise<void> {
  await page.goto(address, { waitUntil: "load", timeout: 1 })
}

export function emitAll(page: FakePage, emissions: Emission[]): void {
  emissions.forEach((emission) => page.emit(emission))
}

export const urlsOf = (watch: Watch) => watch.navigations.map(({ url }) => url)

/** Whether the promise has settled by now; both sides are one `then` deep, so a settled one wins. */
export function settled(promise: Promise<unknown>): Promise<boolean> {
  return Promise.race([promise.then(() => true), Promise.resolve().then(() => false)])
}
