import { createRequire } from "node:module"
import { join } from "node:path"

/** The name the engine's library is installed under. */
const LIBRARY_NAME = "playwright-core"
/** The address the proxy listens on, which the browser is told to use and is the one name it may resolve. */
const PROXY_ADDRESS = "127.0.0.1"

/** Makes every name the browser would resolve by itself fail, so only the proxy's literal address is reached directly. */
const NO_OWN_RESOLVING = `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${PROXY_ADDRESS}`
/** Stops QUIC, which runs over UDP and so would go around the proxy. */
const NO_QUIC = "--disable-quic"
/** Stops the pings a link may ask the browser to send, which are requests of the browser's own. */
const NO_PINGS = "--no-pings"
/** Stops WebRTC from sending UDP anywhere but through the proxy; the switch without `force-` does not. */
const NO_WEBRTC_UDP = "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"
/** The arguments the browser is started with, besides the proxy. */
export const LAUNCH_ARGS: readonly string[] = [NO_OWN_RESOLVING, NO_QUIC, NO_PINGS, NO_WEBRTC_UDP]

/** A frame of a page; the driver only tells one from another. */
export type Frame = object

/** What a page logged to its console. */
export type ConsoleMessage = {
  type(): string
  text(): string
  location(): { url: string }
}

/** A request a page made. */
export type PageRequest = {
  url(): string
  resourceType(): string
  failure(): { errorText: string } | null
  isNavigationRequest(): boolean
  frame(): Frame
  redirectedFrom(): PageRequest | null
}

/** The answer to a request. */
export type PageResponse = {
  status(): number
  url(): string
  request(): PageRequest
}

/** A WebSocket a page opened. */
type PageWebSocket = {
  url(): string
}

/** A dialog a page opened. */
export type Dialog = {
  dismiss(): Promise<void>
}

/** What each event of a page carries; a download is only counted, so nothing of it is described. */
export type PageEvents = {
  console: ConsoleMessage
  pageerror: Error
  request: PageRequest
  requestfailed: PageRequest
  /** A request whose response has arrived in full. */
  requestfinished: PageRequest
  /** The main frame's document has loaded; the page itself is passed, and nothing of it is used. */
  load: object
  /** A frame went to another address: another document arrived in it, or its document changed its own address. */
  framenavigated: Frame
  response: PageResponse
  websocket: PageWebSocket
  dialog: Dialog
  download: object
}

/** The options of a screenshot the driver takes. */
export type ScreenshotOptions = {
  path: string
  fullPage: boolean
  animations: "disabled"
  caret: "hide"
  /** Relative to the whole page when `fullPage` is set. */
  clip?: { x: number; y: number; width: number; height: number }
}

/** A page of a browser context. */
export type Page = {
  on<E extends keyof PageEvents>(event: E, listener: (payload: PageEvents[E]) => void): unknown
  goto(url: string, options: { waitUntil: "load"; timeout: number }): Promise<PageResponse | null>
  url(): string
  mainFrame(): Frame
  waitForLoadState(state: "networkidle", options: { timeout: number }): Promise<void>
  waitForSelector(selector: string, options: { state: "visible"; timeout: number }): Promise<unknown>
  /** A string is evaluated as an expression, which a page's content security policy does not stop. */
  evaluate(expression: string): Promise<unknown>
  keyboard: { press(key: string): Promise<void> }
  screenshot(options: ScreenshotOptions): Promise<unknown>
  close(): Promise<void>
}

/** What a context is made with. */
export type ContextOptions = {
  viewport: { width: number; height: number }
  deviceScaleFactor: number
  colorScheme: "light" | "dark"
  reducedMotion: "reduce" | "no-preference"
  hasTouch: boolean
  isMobile: boolean
  acceptDownloads: boolean
}

/** A browser context: pages that share no state with any other context. */
export type BrowserContext = {
  on(event: "page", listener: (page: Page) => void): unknown
  newPage(): Promise<Page>
  close(): Promise<void>
}

/** A running browser. */
export type Browser = {
  version(): string
  newContext(options: ContextOptions): Promise<BrowserContext>
  close(): Promise<void>
}

/** What the browser is started with. */
export type LaunchOptions = {
  headless: boolean
  /** Whether the browser runs in Chromium's sandbox; the library leaves it out unless this is true. */
  chromiumSandbox: boolean
  proxy: { server: string }
  args: string[]
}

/** The members of the engine's library the driver uses. */
export type Library = {
  chromium: { launch(options: LaunchOptions): Promise<Browser> }
}

/** The library installed in the engine's directory; it is found there at run time, never bundled. */
export function loadLibrary(engineDir: string): Library {
  return createRequire(join(engineDir, "package.json"))(LIBRARY_NAME) as Library
}

/**
 * Starts the headless browser, in Chromium's sandbox when `sandbox` is set, with every request, loopback ones
 * included, sent through the proxy on `proxyPort`.
 */
export function launchBrowser(library: Library, proxyPort: number, sandbox: boolean): Promise<Browser> {
  return library.chromium.launch({
    headless: true,
    chromiumSandbox: sandbox,
    proxy: { server: `http://${PROXY_ADDRESS}:${proxyPort}` },
    args: [...LAUNCH_ARGS],
  })
}
