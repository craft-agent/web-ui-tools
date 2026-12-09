import { describe, expect, test } from "bun:test"
import { MAX_ENTRIES, MAX_KINDS, MAX_TEXT } from "../core/page/protocol"
import type { ConsoleMessage, Dialog } from "./library"
import {
  CHILD_FRAME,
  fakeLibrary,
  fakeRequest,
  fakeResponse,
  loadEnv,
  type Emission,
  type FakeContext,
} from "./library.testing"
import { runLoad } from "./load"
import type { Refused } from "./proxy"
import { PAGE_URL as URL, driverLoad } from "./request.testing"

function message(type: string, text: string, url = ""): ConsoleMessage {
  return { type: () => type, text: () => text, location: () => ({ url }) }
}

/** Runs one load whose page emits the events, with the proxy refusing what the queue says. */
async function load(events: Emission[], refusals: Refused[][] = [[]], popups = 0) {
  const fakes = fakeLibrary({ scripts: { [URL]: { events, popups } }, refusals })
  const reply = await runLoad(loadEnv(fakes), driverLoad({ url: URL }))
  return { reply, fakes, context: fakes.browser.contexts[0] as FakeContext }
}

describe("the console and the page's errors", () => {
  test("are listed with their type, text and the URL they come from", async () => {
    const { reply } = await load([
      { event: "console", payload: message("error", "Failed to fetch", "http://localhost:3000/app.js") },
      { event: "console", payload: message("error", "second") },
    ])
    expect(reply.console).toEqual([
      { type: "error", text: "Failed to fetch", url: "http://localhost:3000/app.js" },
      { type: "error", text: "second", url: null },
    ])
  })

  test("keep errors only, so logging cannot push one out", async () => {
    const { reply } = await load([
      { event: "console", payload: message("log", "hello") },
      { event: "console", payload: message("warning", "careful") },
      { event: "console", payload: message("error", "boom") },
    ])
    expect(reply.console).toEqual([{ type: "error", text: "boom", url: null }])
  })

  test("keep the first line of a page error", async () => {
    const { reply } = await load([
      { event: "pageerror", payload: new Error("x is not defined\n    at app.js:1:1") },
      { event: "pageerror", payload: new Error("second") },
    ])
    expect(reply.page_errors).toEqual(["x is not defined", "second"])
  })

  test("keep the first 50 entries and say how many were left out", async () => {
    const events = Array.from({ length: MAX_ENTRIES + 1 }, (_, index): Emission => ({
      event: "console",
      payload: message("error", `line ${index}`),
    }))
    const { reply } = await load(events)
    expect(reply.console).toHaveLength(MAX_ENTRIES)
    expect(reply.console[MAX_ENTRIES - 1].text).toBe(`line ${MAX_ENTRIES - 1}`)
    expect(reply.cut).toEqual({ console: 1 })
  })

  test("are cut to the text budget", async () => {
    const { reply } = await load([{ event: "console", payload: message("error", "x".repeat(400)) }])
    expect(Array.from(reply.console[0].text)).toHaveLength(MAX_TEXT)
    expect(reply.console[0].text.endsWith("…")).toBe(true)
  })
})

describe("the requests that failed", () => {
  test("a subresource that answered with an error is an HTTP failure", async () => {
    const { reply } = await load([
      {
        event: "response",
        payload: fakeResponse(
          "http://localhost:3000/missing.png",
          404,
          fakeRequest("http://localhost:3000/missing.png", { kind: "image" }),
        ),
      },
      {
        event: "response",
        payload: fakeResponse(
          "http://localhost:3000/ok.png",
          200,
          fakeRequest("http://localhost:3000/ok.png", { kind: "image" }),
        ),
      },
    ])
    expect(reply.http_failures).toEqual([{ url: "http://localhost:3000/missing.png", status: 404, kind: "image" }])
  })

  test("the page's own document is not one: its status is the load's", async () => {
    const own = fakeRequest(URL, { navigation: true, kind: "document" })
    const { reply } = await load([{ event: "response", payload: fakeResponse(URL, 404, own) }])
    expect(reply.http_failures).toEqual([])
  })

  test("a frame's document is one", async () => {
    const frame = fakeRequest("http://localhost:3000/frame", { navigation: true, kind: "document", frame: CHILD_FRAME })
    const { reply } = await load([{ event: "response", payload: fakeResponse(frame.url(), 500, frame) }])
    expect(reply.http_failures).toEqual([{ url: "http://localhost:3000/frame", status: 500, kind: "document" }])
  })

  test("to a host inside the rule is a failed request, with its error and kind", async () => {
    const failed = fakeRequest("http://localhost:3000/api", { kind: "fetch", error: "net::ERR_CONNECTION_RESET" })
    const unexplained = fakeRequest("http://localhost:3000/other", { kind: "xhr" })
    const { reply } = await load([
      { event: "requestfailed", payload: failed },
      { event: "requestfailed", payload: unexplained },
    ])
    expect(reply.failed_requests).toEqual([
      { url: "http://localhost:3000/api", error: "net::ERR_CONNECTION_RESET", kind: "fetch" },
      { url: "http://localhost:3000/other", error: "failed", kind: "xhr" },
    ])
    expect(reply.blocked).toEqual([])
  })

  test("that the page or the browser cancelled is none", async () => {
    const cancelled = fakeRequest("http://localhost:3000/api", { kind: "fetch", error: "net::ERR_ABORTED" })
    const { reply } = await load([{ event: "requestfailed", payload: cancelled }])
    expect(reply.failed_requests).toEqual([])
  })
})

describe("what was blocked", () => {
  const refusals: Refused[][] = [
    [
      { host: "cdn.example", port: 443, count: 5 },
      { host: "tracker.example", port: 80, count: 2 },
    ],
  ]

  test("is what the proxy refused, with the kinds the page's events showed, sorted and without repeats", async () => {
    const { reply } = await load(
      [
        { event: "request", payload: fakeRequest("https://cdn.example/a.js", { kind: "script" }) },
        { event: "request", payload: fakeRequest("https://cdn.example/b.js", { kind: "script" }) },
        { event: "request", payload: fakeRequest("https://cdn.example/c.png", { kind: "image" }) },
        {
          event: "requestfailed",
          payload: fakeRequest("https://cdn.example/d.css", {
            kind: "stylesheet",
            error: "net::ERR_TUNNEL_CONNECTION_FAILED",
          }),
        },
        { event: "websocket", payload: { url: () => "wss://cdn.example/socket" } },
      ],
      refusals,
    )
    expect(reply.blocked).toEqual([
      { host: "cdn.example", port: 443, count: 5, kinds: ["image", "script", "stylesheet", "websocket"] },
      { host: "tracker.example", port: 80, count: 2, kinds: [] },
    ])
  })

  test("lists no more kinds for a host than the reply may hold", async () => {
    const events = Array.from({ length: MAX_KINDS + 1 }, (_, index): Emission => ({
      event: "request",
      payload: fakeRequest("https://cdn.example/a", { kind: `kind-${String(index).padStart(2, "0")}` }),
    }))
    const { reply } = await load(events, [[{ host: "cdn.example", port: 443, count: MAX_KINDS + 1 }]])
    expect(reply.blocked[0]?.kinds).toHaveLength(MAX_KINDS)
    expect(reply.blocked[0]?.count).toBe(MAX_KINDS + 1)
  })

  test("is no failed request, whether it failed or was still pending", async () => {
    const { reply } = await load(
      [
        { event: "request", payload: fakeRequest("https://cdn.example/pending.js", { kind: "script" }) },
        {
          event: "requestfailed",
          payload: fakeRequest("https://cdn.example/a.js", { kind: "script", error: "net::ERR_FAILED" }),
        },
      ],
      refusals,
    )
    expect(reply.failed_requests).toEqual([])
  })

  test("keeps one host's ports apart", async () => {
    const { reply } = await load(
      [
        { event: "request", payload: fakeRequest("http://cdn.example:8080/a.js", { kind: "script" }) },
        { event: "request", payload: fakeRequest("http://cdn.example/b.png", { kind: "image" }) },
        { event: "websocket", payload: { url: () => "ws://cdn.example/socket" } },
      ],
      [
        [
          { host: "cdn.example", port: 8080, count: 1 },
          { host: "cdn.example", port: 80, count: 1 },
        ],
      ],
    )
    expect(reply.blocked.map(({ port, kinds }) => ({ port, kinds }))).toEqual([
      { port: 8080, kinds: ["script"] },
      { port: 80, kinds: ["image", "websocket"] },
    ])
  })

  test("leaves out a request that goes to no host", async () => {
    const { reply } = await load([{ event: "request", payload: fakeRequest("data:text/plain,hi", { kind: "image" }) }])
    expect(reply.blocked).toEqual([])
  })

  test("is the refusals of this load alone, taken once its context is closed", async () => {
    const { fakes, reply } = await load([], refusals)
    expect(fakes.log).toEqual(["context closed", "refused taken"])
    expect(reply.blocked).toHaveLength(2)
  })
})

describe("what the page tried to do", () => {
  test("a dialog is dismissed and counted", async () => {
    const dismissed: number[] = []
    const dialog = (id: number): Dialog => ({ dismiss: async () => void dismissed.push(id) })
    const { reply } = await load([
      { event: "dialog", payload: dialog(1) },
      { event: "dialog", payload: dialog(2) },
    ])
    expect(dismissed).toEqual([1, 2])
    expect(reply.dismissed).toEqual({ dialogs: 2, downloads: 0, popups: 0 })
  })

  test("a dialog that cannot be dismissed is still counted", async () => {
    const stuck: Dialog = {
      dismiss: async () => {
        throw new Error("gone")
      },
    }
    const { reply } = await load([{ event: "dialog", payload: stuck }])
    expect(reply.dismissed.dialogs).toBe(1)
  })

  test("a download is counted", async () => {
    const { reply } = await load([{ event: "download", payload: {} }])
    expect(reply.dismissed).toEqual({ dialogs: 0, downloads: 1, popups: 0 })
  })

  test("a window it opens is closed and counted, and its own page is not one", async () => {
    const { reply, context } = await load([], [[]], 2)
    expect(reply.dismissed).toEqual({ dialogs: 0, downloads: 0, popups: 2 })
    expect(context.pages).toHaveLength(3)
    expect(context.pages.map((page) => page.closed)).toEqual([false, true, true])
  })
})
