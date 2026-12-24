import { writeFile } from "node:fs/promises"
import { parseHostRule } from "../core/page/hosts"
import type {
  Browser,
  BrowserContext,
  ContextOptions,
  Frame,
  Library,
  LaunchOptions,
  Page,
  PageEvents,
  PageRequest,
  PageResponse,
  ScreenshotOptions,
} from "./library"
import type { LoadEnv } from "./load"
import type { FilterProxy, Refused } from "./proxy"
import type { DriverDeps } from "./run"

/** The main frame of every fake page, and another frame of it. */
export const MAIN_FRAME: Frame = { name: "main" }
export const CHILD_FRAME: Frame = { name: "child" }

/** One event a page emits, whatever its kind; with a `url`, the page is at it from this event on. */
export type Emission = { [E in keyof PageEvents]: { event: E; payload: PageEvents[E]; url?: string } }[keyof PageEvents]

/** What a fake page does when it is sent to a URL. */
export type PageScript = {
  /** Emitted in order before `goto` settles. */
  events?: Emission[]
  /** Emitted in order when the page is first asked whether its network went quiet, as a loaded page does. */
  afterLoad?: Emission[]
  /** Emitted in order while the page's selector is awaited, once the wait is under way. */
  selecting?: Emission[]
  /** Emitted in order as an evaluation starts; `call` counts the page's evaluations from 0. */
  evaluating?: (call: number) => Emission[]
  /** Emitted in order as the page's context closes, which is what a page does after its last step. */
  atClose?: Emission[]
  /** What `goto` resolves with; a response of status 200 for the URL when left out. */
  response?: PageResponse | null
  /** What `goto` rejects with, instead of a response. */
  error?: Error
  /** `goto` never settles once its events are emitted: a document that never loads. */
  hangs?: boolean
  /** Run as `goto` starts, such as a test moving its clock. */
  during?: () => void
  /** The page's URL once it has loaded; the URL it was sent to when left out. */
  url?: string
  /** The page's URL from the first time it is asked whether its network went quiet, as of a page that went on by itself once it had loaded. */
  urlAfterLoad?: string
  /** The page's URL from the start of an evaluation on, when it gives one; `call` counts the page's evaluations from 0. */
  urlWhileEvaluating?: (call: number) => string | undefined
  /** The value of an evaluated expression; `call` counts the page's evaluations from 0. */
  evaluate?: (expression: string, call: number) => unknown
  /** Whether the selector appears; it does when left out. */
  selector?: boolean
  /** The wait for the selector never settles once `selecting` is emitted. */
  selectorHangs?: boolean
  /** Whether the network goes quiet, which it does when left out; `wait` counts the page's waits for it from 0. */
  idle?: boolean | ((wait: number) => boolean)
  /** How many pages the context opens as `goto` starts. */
  popups?: number
  /** The size of the image a screenshot writes. */
  image?: { width: number; height: number }
}

export type FakePage = Page & {
  closed: boolean
  gotos: { url: string; timeout: number }[]
  evaluated: string[]
  keys: string[]
  selectors: { selector: string; timeout: number }[]
  idles: number[]
  screenshots: ScreenshotOptions[]
  /** Emits one event to the page's listeners. */
  emit(emission: Emission): void
  /** Emits what the page's script says it does as its context closes. */
  closing(): void
}

export type FakeContext = BrowserContext & {
  options: ContextOptions
  pages: FakePage[]
  closed: boolean
  /** Tells the context's listeners that the page opened. */
  opened(page: Page): void
}

export type FakeBrowser = Browser & { contexts: FakeContext[]; closed: boolean }

export type FakeProxy = FilterProxy & { closed: boolean }

/** A fake library with everything a run did to it. */
export type Fakes = {
  library: Library
  browser: FakeBrowser
  proxy: FakeProxy
  launches: LaunchOptions[]
  /** What happened to the browser, its contexts and the proxy, in order. */
  log: string[]
}

export type FakeOptions = {
  scripts?: Record<string, PageScript>
  /** What each `takeRefused` returns, one entry per call; none left means nothing was refused. */
  refusals?: Refused[][]
  /** What `refusedSoFar` gives: what had been refused when a navigation started; nothing when left out. */
  refusedSoFar?: Refused[]
  launchError?: Error
  version?: string
}

/** The error the library gives for an operation that outlived its timeout. */
export function timeoutError(): Error {
  return Object.assign(new Error("Timeout 1ms exceeded.\nCall log:\n  - waiting"), { name: "TimeoutError" })
}

type RequestInit = { kind?: string; error?: string; navigation?: boolean; frame?: Frame; from?: PageRequest }

export function fakeRequest(url: string, init: RequestInit = {}): PageRequest {
  return {
    url: () => url,
    resourceType: () => init.kind ?? "other",
    failure: () => (init.error === undefined ? null : { errorText: init.error }),
    isNavigationRequest: () => init.navigation ?? false,
    frame: () => init.frame ?? MAIN_FRAME,
    redirectedFrom: () => init.from ?? null,
  }
}

export function fakeResponse(url: string, status: number, request: PageRequest = fakeRequest(url)): PageResponse {
  return { status: () => status, url: () => url, request: () => request }
}

/** The bytes of a PNG file's start: its signature and a header chunk of the given size. */
export function pngHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(29)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header)
  header.writeUInt32BE(13, 8)
  header.write("IHDR", 12, "latin1")
  header.writeUInt32BE(width, 16)
  header.writeUInt32BE(height, 20)
  return header
}

function fakePage(context: FakeContext, scripts: Record<string, PageScript>): FakePage {
  const listeners = new Map<string, ((payload: unknown) => void)[]>()
  let script: PageScript = {}
  let current = "about:blank"
  const emit = ({ event, payload, url }: Emission) => {
    current = url ?? current
    for (const listener of listeners.get(event) ?? []) listener(payload)
  }
  const page: FakePage = {
    closed: false,
    gotos: [],
    evaluated: [],
    keys: [],
    selectors: [],
    idles: [],
    screenshots: [],
    emit,
    on(event, listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener as (payload: unknown) => void])
    },
    async goto(url, options) {
      page.gotos.push({ url, timeout: options.timeout })
      script = scripts[url] ?? {}
      script.during?.()
      for (let index = 0; index < (script.popups ?? 0); index += 1) context.opened(await context.newPage())
      script.events?.forEach(emit)
      if (script.hangs) return new Promise<never>(() => {})
      if (script.error !== undefined) throw script.error
      current = script.url ?? url
      return script.response === undefined
        ? fakeResponse(url, 200, fakeRequest(url, { navigation: true }))
        : script.response
    },
    url: () => current,
    mainFrame: () => MAIN_FRAME,
    async waitForLoadState(_state, options) {
      page.idles.push(options.timeout)
      if (page.idles.length === 1) {
        current = script.urlAfterLoad ?? current
        script.afterLoad?.forEach(emit)
      }
      const quiet = typeof script.idle === "function" ? script.idle(page.idles.length - 1) : script.idle
      if (quiet === false) throw timeoutError()
    },
    async waitForSelector(selector, options) {
      page.selectors.push({ selector, timeout: options.timeout })
      // Yields first, so that the events come to a caller that is already waiting, as they do in a browser.
      await Promise.resolve()
      script.selecting?.forEach(emit)
      if (script.selectorHangs) return new Promise<never>(() => {})
      if (script.selector === false) throw timeoutError()
    },
    async evaluate(expression) {
      current = script.urlWhileEvaluating?.(page.evaluated.length) ?? current
      script.evaluating?.(page.evaluated.length).forEach(emit)
      page.evaluated.push(expression)
      return script.evaluate?.(expression, page.evaluated.length - 1)
    },
    keyboard: {
      async press(key) {
        page.keys.push(key)
      },
    },
    async screenshot(options) {
      page.screenshots.push(options)
      const { width, height } = script.image ?? { width: 1280, height: 800 }
      await writeFile(options.path, pngHeader(width, height))
    },
    async close() {
      page.closed = true
    },
    closing() {
      script.atClose?.forEach(emit)
    },
  }
  return page
}

function fakeContext(options: ContextOptions, scripts: Record<string, PageScript>, log: string[]): FakeContext {
  const listeners: ((page: Page) => void)[] = []
  const context: FakeContext = {
    options,
    pages: [],
    closed: false,
    on(_event, listener) {
      listeners.push(listener)
    },
    opened: (page) => listeners.forEach((listener) => listener(page)),
    async newPage() {
      const page = fakePage(context, scripts)
      context.pages.push(page)
      return page
    },
    async close() {
      context.pages.forEach((page) => page.closing())
      context.closed = true
      log.push("context closed")
    },
  }
  return context
}

/** A proxy on a fixed port; `takeRefused` gives the queued refusals one call at a time. */
export function fakeProxy(log: string[], refusals: Refused[][] = [], soFar: Refused[] = []): FakeProxy {
  const queue = [...refusals]
  const proxy: FakeProxy = {
    port: 4_321,
    closed: false,
    takeRefused() {
      log.push("refused taken")
      return queue.shift() ?? []
    },
    refusedSoFar: () => soFar.map((entry) => ({ ...entry })),
    async close() {
      proxy.closed = true
      log.push("proxy closed")
    },
  }
  return proxy
}

/** A library whose browser starts at once and whose pages do what their URL's script says. */
export function fakeLibrary(options: FakeOptions = {}): Fakes {
  const { scripts = {}, refusals, refusedSoFar, launchError, version = "Fake/1.0" } = options
  const log: string[] = []
  const launches: LaunchOptions[] = []
  const browser: FakeBrowser = {
    contexts: [],
    closed: false,
    version: () => version,
    async newContext(options) {
      const context = fakeContext(options, scripts, log)
      browser.contexts.push(context)
      return context
    },
    async close() {
      browser.closed = true
      log.push("browser closed")
    },
  }
  const library: Library = {
    chromium: {
      async launch(options) {
        launches.push(options)
        if (launchError !== undefined) throw launchError
        return browser
      },
    },
  }
  return { library, browser, proxy: fakeProxy(log, refusals, refusedSoFar), launches, log }
}

/** The dependencies of a run that use the fakes; the clock stands still unless given. */
export function fakeDeps(fakes: Fakes, now: () => number = () => 0): Partial<DriverDeps> {
  return { loadLibrary: () => fakes.library, startProxy: async () => fakes.proxy, now }
}

/** A clock a test moves by hand. */
export function fakeClock(start = 0): { now: () => number; advance: (ms: number) => void } {
  let time = start
  return { now: () => time, advance: (ms) => void (time += ms) }
}

/** The environment of one load on the fakes: hosts `localhost` only, a clock that stands still, a long deadline. */
export function loadEnv(fakes: Fakes, overrides: Partial<LoadEnv> = {}): LoadEnv {
  return {
    browser: fakes.browser,
    proxy: fakes.proxy,
    rule: parseHostRule(["localhost"]),
    scratchDir: "/scratch",
    sources: {},
    pageTimeoutMs: 30_000,
    now: () => 0,
    deadline: 600_000,
    ...overrides,
  }
}
