import { describe, expect, test } from "bun:test"
import { MAX_TEXT, type DriverLoad, type DriverLoadReply } from "../core/page/protocol"
import {
  CHILD_FRAME,
  fakeClock,
  fakeLibrary,
  fakeRequest,
  fakeResponse,
  loadEnv,
  timeoutError,
  type Emission,
  type FakePage,
  type Fakes,
  type PageScript,
} from "./library.testing"
import { runLoad, type LoadEnv } from "./load"
import { PAGE_URL as URL, driverLoad } from "./request.testing"

/** Runs one load of the URL, or of the one the overrides ask for, on a fake library whose page does what the script says. */
async function load(
  script: PageScript,
  overrides: Partial<DriverLoad> = {},
  env: Partial<LoadEnv> = {},
): Promise<{ reply: DriverLoadReply; fakes: Fakes; page: FakePage }> {
  const fakes = fakeLibrary({ scripts: { [overrides.url ?? URL]: script } })
  const reply = await runLoad(loadEnv(fakes, env), driverLoad({ url: URL, ...overrides }))
  return { reply, fakes, page: fakes.browser.contexts[0].pages[0] }
}

describe("the context of a load", () => {
  test("is fresh, closed after the load, and holds the viewport", async () => {
    const { fakes } = await load({}, { viewport: { width: 375, height: 812 } })
    expect(fakes.browser.contexts).toHaveLength(1)
    expect(fakes.browser.contexts[0].options).toMatchObject({ viewport: { width: 375, height: 812 } })
    expect(fakes.browser.contexts[0].closed).toBe(true)
  })

  test("takes the color scheme, at one device pixel per pixel and with no download kept", async () => {
    const { fakes } = await load({}, { color_scheme: "dark" })
    expect(fakes.browser.contexts[0].options).toMatchObject({
      colorScheme: "dark",
      deviceScaleFactor: 1,
      acceptDownloads: false,
    })
  })

  test.each<[boolean, "reduce" | "no-preference"]>([
    [true, "reduce"],
    [false, "no-preference"],
  ])("reduced motion %p is %p", async (reducedMotion, expected) => {
    const { fakes } = await load({}, { reduced_motion: reducedMotion })
    expect(fakes.browser.contexts[0].options.reducedMotion).toBe(expected)
  })

  test.each([true, false])("touch %p is touch and a mobile browser, or neither", async (touch) => {
    const { fakes } = await load({}, { touch })
    expect(fakes.browser.contexts[0].options).toMatchObject({ hasTouch: touch, isMobile: touch })
  })
})

describe("a page that loads", () => {
  test("is loaded, with its status, its final URL and the redirects that led to it, first to last", async () => {
    const first = fakeRequest("http://localhost:3000/a", { navigation: true })
    const second = fakeRequest("http://localhost:3000/b", { navigation: true, from: first })
    const last = fakeRequest("http://localhost:3000/c", { navigation: true, from: second })
    const { reply, page } = await load({
      response: fakeResponse("http://localhost:3000/c", 200, last),
      url: "http://localhost:3000/c",
    })
    expect(reply).toMatchObject({
      id: "home",
      outcome: "loaded",
      status: 200,
      final_url: "http://localhost:3000/c",
      redirects: ["http://localhost:3000/a", "http://localhost:3000/b"],
    })
    expect(reply).not.toHaveProperty("detail")
    expect(page.gotos).toEqual([{ url: URL, timeout: 30_000 }])
  })

  test("has no redirects when the response was not redirected", async () => {
    const { reply } = await load({})
    expect(reply).toMatchObject({ outcome: "loaded", status: 200, final_url: URL, redirects: [] })
  })

  test("has no status when the navigation gave no response", async () => {
    const { reply } = await load({ response: null })
    expect(reply).toMatchObject({ outcome: "loaded", status: null, final_url: URL })
  })

  test("is loaded with the status of an error document, and its steps run", async () => {
    const response = fakeResponse(URL, 500, fakeRequest(URL, { navigation: true }))
    const { reply, page } = await load(
      { response, evaluate: () => 7 },
      { steps: [{ kind: "evaluate", script: "() => 7" }] },
    )
    expect(reply).toMatchObject({ outcome: "loaded", status: 500, http_failures: [] })
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
    expect(page.evaluated).toHaveLength(1)
  })

  test("is ready when its network goes quiet, and still loaded when it does not", async () => {
    expect((await load({})).reply.ready).toEqual({ selector: null, quiet: true, warmed: false })
    const { reply, page } = await load({ idle: false })
    expect(reply).toMatchObject({ outcome: "loaded", ready: { selector: null, quiet: false, warmed: false } })
    expect(page.idles).toEqual([5_000])
  })

  test("waits for the selector, visible, within the time that is left", async () => {
    const { reply, page } = await load({}, { wait_for: "main h1" })
    expect(reply.ready).toEqual({ selector: "found", quiet: true, warmed: false })
    expect(page.selectors).toEqual([{ selector: "main h1", timeout: 30_000 }])
  })
})

describe("the warm-up", () => {
  test("is evaluated only when asked, as one scroll down and back", async () => {
    expect((await load({})).page.evaluated).toEqual([])
    const { reply, page } = await load({}, { warm_up: true })
    expect(page.evaluated).toHaveLength(1)
    expect(page.evaluated[0]).toContain("window.scrollBy")
    expect(page.evaluated[0]).toContain("window.scrollTo")
    expect(reply.ready).toEqual({ selector: null, quiet: true, warmed: true })
    expect(page.idles).toHaveLength(2)
  })

  test("that fails leaves the page loaded and not warmed", async () => {
    const { reply } = await load(
      {
        evaluate: () => {
          throw new Error("Execution context was destroyed")
        },
      },
      { warm_up: true },
    )
    expect(reply).toMatchObject({ outcome: "loaded", ready: { selector: null, quiet: true, warmed: false } })
  })
})

describe("a page that does not load", () => {
  test("is a failed load, with the first line of the error alone", async () => {
    const error = new Error(
      "page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/\nCall log:\n  - navigating",
    )
    const { reply, page } = await load({ error }, { steps: [{ kind: "evaluate", script: "() => 1" }] })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: "page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/",
      status: null,
      final_url: null,
      redirects: [],
      ready: { selector: null, quiet: false, warmed: false },
      steps: [],
    })
    expect(page.idles).toEqual([])
  })

  test("is a failed load that names the seconds when it timed out", async () => {
    const { reply } = await load({ error: timeoutError() }, {}, { pageTimeoutMs: 12_500 })
    expect(reply).toMatchObject({ outcome: "load_failed", detail: "The page was not ready within 13 s." })
  })

  test("is held to the time the run has left when that is shorter than the page's", async () => {
    const { page } = await load({}, {}, { pageTimeoutMs: 30_000, deadline: 4_000 })
    expect(page.gotos[0].timeout).toBe(4_000)
  })

  test("is a failed load, with no steps and a missing selector, when the selector does not appear", async () => {
    const { reply, page } = await load(
      { selector: false },
      { wait_for: "#secret-id", warm_up: true, steps: [{ kind: "evaluate", script: "() => 1" }] },
    )
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: "The selector did not appear within the page's time.",
      status: 200,
      final_url: URL,
      ready: { selector: "missing", quiet: true, warmed: false },
      steps: [],
    })
    expect(reply.detail).not.toContain("secret-id")
    expect(page.evaluated).toEqual([])
  })

  test("is blocked when the main frame's navigation to a host outside the rule failed", async () => {
    const blocked = fakeRequest("https://elsewhere.example/landing", { navigation: true, kind: "document" })
    const { reply } = await load({
      events: [
        { event: "request", payload: blocked },
        {
          event: "requestfailed",
          payload: fakeRequest(blocked.url(), { navigation: true, error: "net::ERR_TUNNEL_CONNECTION_FAILED" }),
        },
      ],
      error: new Error("page.goto: net::ERR_TUNNEL_CONNECTION_FAILED"),
    })
    expect(reply).toMatchObject({
      outcome: "redirect_blocked",
      detail: "The page went to elsewhere.example, which is outside the allowed hosts.",
      status: null,
    })
  })

  test("is not blocked for a failed subresource of a host outside the rule", async () => {
    const { reply } = await load({
      events: [{ event: "request", payload: fakeRequest("https://cdn.example/a.js", { kind: "script" }) }],
      error: new Error("page.goto: net::ERR_ABORTED"),
    })
    expect(reply.outcome).toBe("load_failed")
  })

  test("is a time limit when the run's time ran out during the navigation", async () => {
    const clock = fakeClock()
    const { reply } = await load(
      { error: timeoutError(), during: () => clock.advance(5_000) },
      { steps: [{ kind: "evaluate", script: "() => 1" }] },
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply).toMatchObject({ outcome: "time_limit", detail: "The run's time was up.", steps: [] })
  })

  test("is a time limit when the run's time ran out after it loaded, and its steps do not run", async () => {
    const clock = fakeClock()
    const { reply, page } = await load(
      { during: () => clock.advance(5_000) },
      { steps: [{ kind: "evaluate", script: "() => 1" }] },
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply).toMatchObject({ outcome: "time_limit", status: 200, steps: [] })
    expect(page.evaluated).toEqual([])
  })
})

describe("a page that leaves once it has loaded", () => {
  const leaving = fakeRequest("https://elsewhere.example/landing", { navigation: true, kind: "document" })
  const leaves: Emission = { event: "request", payload: leaving }
  const detail = "The page went to elsewhere.example, which is outside the allowed hosts."
  const step = { kind: "evaluate" as const, script: "() => 1" }
  const took = fakeRequest("https://elsewhere.example/landing", {
    navigation: true,
    kind: "document",
    error: "net::ERR_ABORTED",
  })

  test("is blocked when its main frame went to a host outside the rule while it got ready: no step runs, and its own status stays", async () => {
    const { reply, page } = await load({ afterLoad: [leaves] }, { steps: [step] })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", detail, status: 200, final_url: URL, steps: [] })
    expect(page.evaluated).toEqual([])
  })

  test("is blocked, not a failed load, when its selector did not appear because it left", async () => {
    const { reply } = await load({ afterLoad: [leaves], selector: false }, { wait_for: "main h1" })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", detail })
  })

  test("is blocked when it left while a step ran: no later step runs and no step's result is kept", async () => {
    const { reply, page } = await load(
      { evaluating: (call) => (call === 0 ? [leaves] : []), evaluate: () => 1 },
      { steps: [step, step] },
    )
    expect(reply).toMatchObject({ outcome: "redirect_blocked", steps: [] })
    expect(page.evaluated).toHaveLength(1)
  })

  test("is blocked when it left during its last step", async () => {
    const { reply } = await load({ evaluating: () => [leaves], evaluate: () => 1 }, { steps: [step] })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", steps: [] })
  })

  test("is loaded, with its step's result, when it left after its last step", async () => {
    const { reply } = await load({ atClose: [leaves], evaluate: () => 7 }, { steps: [step] })
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test("is loaded when the page took that navigation back", async () => {
    const { reply } = await load(
      {
        afterLoad: [
          { event: "request", payload: took },
          { event: "requestfailed", payload: took },
        ],
        evaluate: () => 7,
      },
      { steps: [step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test("is blocked by the navigation that followed one it took back", async () => {
    const { reply } = await load(
      {
        afterLoad: [{ event: "request", payload: took }, { event: "requestfailed", payload: took }, leaves],
      },
      { steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "redirect_blocked", detail, steps: [] })
  })

  test("stays blocked when an older navigation is cancelled after the one that failed", async () => {
    const older = fakeRequest("https://first.example/", {
      navigation: true,
      kind: "document",
      error: "net::ERR_ABORTED",
    })
    const failed = fakeRequest(leaving.url(), {
      navigation: true,
      kind: "document",
      error: "net::ERR_TUNNEL_CONNECTION_FAILED",
    })
    const { reply } = await load({
      afterLoad: [
        { event: "request", payload: older },
        leaves,
        { event: "requestfailed", payload: failed },
        { event: "requestfailed", payload: older },
      ],
    })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", detail })
  })

  test("is blocked, not out of time, when the run's time also ran out", async () => {
    const clock = fakeClock()
    const { reply } = await load(
      { afterLoad: [leaves], during: () => clock.advance(5_000) },
      {},
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply.outcome).toBe("redirect_blocked")
  })

  test("is loaded when a frame of it, or a request that is no navigation, went outside the rule", async () => {
    const frame = fakeRequest("https://elsewhere.example/frame", {
      navigation: true,
      kind: "document",
      frame: CHILD_FRAME,
    })
    const script = fakeRequest("https://cdn.example/a.js", { kind: "script" })
    const { reply } = await load(
      {
        afterLoad: [
          { event: "request", payload: frame },
          { event: "request", payload: script },
        ],
        evaluate: () => 7,
      },
      { steps: [step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test("is loaded when it went on to an address the rule allows", async () => {
    const next = fakeRequest("http://localhost:3000/next", { navigation: true, kind: "document" })
    const { reply } = await load(
      { afterLoad: [{ event: "request", payload: next }], evaluate: () => 7 },
      { steps: [step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })
})

describe("where a load ended", () => {
  const landed = "http://localhost:3000/landed"
  const step = { kind: "evaluate" as const, script: "() => 1" }

  test("names no address when the page stayed where it was asked for", async () => {
    const { reply } = await load({})
    expect(reply.redirected_to).toBeNull()
  })

  test("names the address a response's redirect led to", async () => {
    const url = "http://localhost:3000/c"
    const { reply } = await load({ response: fakeResponse(url, 200, fakeRequest(url, { navigation: true })), url })
    expect(reply.redirected_to).toBe(url)
  })

  test("names the address the page went on to once it had loaded, which its final URL does not", async () => {
    const { reply } = await load({ urlAfterLoad: landed })
    expect(reply).toMatchObject({ final_url: URL, redirected_to: landed })
  })

  test("names the address the page is at when its last step has ended", async () => {
    const later = "http://localhost:3000/later"
    const { reply } = await load(
      { urlWhileEvaluating: (call) => (call === 1 ? later : undefined), evaluate: () => 1 },
      { steps: [step, step] },
    )
    expect(reply.redirected_to).toBe(later)
    expect(reply.steps).toEqual([
      { ok: true, kind: "evaluate", value: 1 },
      { ok: true, kind: "evaluate", value: 1 },
    ])
  })

  test.each([
    ["a fragment", `${URL}#top`],
    ["a trailing slash", "http://localhost:3000/a/"],
  ])("names an address that differs by %s alone", async (_difference, url) => {
    const { reply } = await load({ url }, { url: url.replace(/(#top|\/)$/, "") })
    expect(reply.redirected_to).toBe(url)
  })

  test("names none for another spelling of the address asked for", async () => {
    const { reply } = await load({ url: "http://localhost:3000/a%7Cb" }, { url: "http://LOCALHOST:3000/a|b" })
    expect(reply).toMatchObject({ outcome: "loaded", redirected_to: null })
  })

  test("names the address of a load whose selector did not appear", async () => {
    const url = "http://localhost:3000/login"
    const { reply } = await load({ selector: false, url }, { wait_for: "#chart" })
    expect(reply).toMatchObject({ outcome: "load_failed", redirected_to: url })
  })

  test("names the address of a load whose time ran out once its navigation had returned", async () => {
    const clock = fakeClock()
    const url = "http://localhost:3000/login"
    const { reply } = await load({ url, during: () => clock.advance(5_000) }, {}, { now: clock.now, deadline: 5_000 })
    expect(reply).toMatchObject({ outcome: "time_limit", redirected_to: url })
  })

  test("compares the two addresses whole, past the length a reply keeps of one", async () => {
    const long = `http://localhost:3000/${"a".repeat(MAX_TEXT)}`
    const stayed = await load({}, { url: long })
    expect(stayed.reply.redirected_to).toBeNull()
    const moved = await load({ urlAfterLoad: `${long}/more` }, { url: long })
    expect(Array.from(moved.reply.redirected_to ?? "")).toHaveLength(MAX_TEXT)
  })

  test("names none when the navigation failed", async () => {
    const { reply } = await load({ error: new Error("page.goto: net::ERR_CONNECTION_REFUSED") })
    expect(reply).toMatchObject({ outcome: "load_failed", redirected_to: null })
  })

  test("names none for a page that went to a host outside the rule", async () => {
    const leaving = fakeRequest("https://elsewhere.example/landing", { navigation: true, kind: "document" })
    const { reply } = await load({
      afterLoad: [{ event: "request", payload: leaving }],
      urlAfterLoad: "chrome-error://chromewebdata/",
    })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", redirected_to: null })
  })

  test("cuts a long address to the reply's budget", async () => {
    const { reply } = await load({ urlAfterLoad: `http://localhost:3000/${"a".repeat(MAX_TEXT)}` })
    expect(Array.from(reply.redirected_to ?? "")).toHaveLength(MAX_TEXT)
    expect(reply.redirected_to?.endsWith("…")).toBe(true)
  })
})
