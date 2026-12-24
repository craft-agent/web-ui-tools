import { describe, expect, test } from "bun:test"
import { CHILD_FRAME, fakeRequest, fakeResponse, type Emission } from "./library.testing"
import { LATER, NEXT, emitAll, loaded, navigation, urlsOf, watched } from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

const NOTHING_HELD = { console: 0, pageErrors: 0, httpFailures: 0, failedRequests: 0, blocked: [] }
/** What a listed navigation says before anything answered or failed it: the first listed one, which is the loader's. */
const FIRST = { own: true, failure: undefined, answer: undefined }
const said: Emission = {
  event: "console",
  payload: { type: () => "error", text: () => "boom", location: () => ({ url: "" }) },
}

describe("a navigation of the main frame", () => {
  test("is listed and under way from its request, with its address and what was held and refused then", async () => {
    const stopped = { host: "cdn.example", port: 443, count: 1 }
    const { page, watch } = await watched(URL, { refusedSoFar: [stopped] })
    const image = fakeRequest(`${URL}a.png`, { kind: "image", error: "net::ERR_FAILED" })
    emitAll(page, [
      { event: "request", payload: fakeRequest("https://cdn.example/a.js", { kind: "script" }) },
      said,
      { event: "pageerror", payload: new Error("boom") },
      { event: "response", payload: fakeResponse(`${URL}b.png`, 404) },
      { event: "requestfailed", payload: image },
      { event: "request", payload: navigation(NEXT) },
    ])
    expect(watch.underWay).toEqual({
      ...FIRST,
      url: NEXT,
      again: false,
      held: {
        console: 1,
        pageErrors: 1,
        httpFailures: 1,
        failedRequests: 1,
        blocked: [{ ...stopped, kinds: ["script"] }],
      },
    })
    expect(watch.navigations).toEqual([watch.underWay!])
  })

  test.each([
    ["the address the page is at", URL, URL],
    ["that address with a fragment", URL, `${URL}#top`],
    ["the address the page is at without its fragment", `${URL}#top`, URL],
    ["that address with another fragment", `${URL}#top`, `${URL}#end`],
  ])("loads the page's address again when its request is for %s", async (_what, at, url) => {
    const { page, watch } = await watched(at)
    page.emit({ event: "request", payload: navigation(url) })
    expect(watch.underWay?.again).toBe(true)
  })

  test("keeps its first address and counts through a redirect", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      said,
      { event: "request", payload: navigation(`${NEXT}/there`, { from: first }) },
    ])
    expect(watch.navigations).toEqual([{ ...FIRST, url: NEXT, again: false, held: NOTHING_HELD }])
    expect(watch.underWay).toBe(watch.navigations[0])
  })

  test("is over once its request has finished and its document has loaded", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT)
    emitAll(page, [{ event: "request", payload: request }, { event: "requestfinished", payload: request }, loaded])
    expect(watch.navigations).toEqual([{ ...FIRST, url: NEXT, again: false, held: NOTHING_HELD }])
    expect(watch.underWay).toBeUndefined()
  })

  test("is over, listed once with its first address, once a redirected request has ended and loaded", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      { event: "request", payload: second },
      { event: "requestfinished", payload: second },
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(watch.underWay).toBeUndefined()
  })

  test("is listed after the one before it, and is the one under way", async () => {
    const { page, watch } = await watched()
    emitAll(page, [
      { event: "request", payload: navigation(NEXT) },
      { event: "request", payload: navigation(LATER) },
    ])
    expect(urlsOf(watch)).toEqual([NEXT, LATER])
    expect(watch.underWay).toBe(watch.navigations[1])
  })

  test("is still under way after a load of the document before it, and over after its own", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER)
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      { event: "request", payload: second },
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([NEXT, LATER])
    expect(watch.underWay?.url).toBe(LATER)
    emitAll(page, [{ event: "requestfinished", payload: second }, loaded])
    expect(urlsOf(watch)).toEqual([NEXT, LATER])
    expect(watch.underWay).toBeUndefined()
  })

  test("is still under way after a load that came before its request ended, which is listed before it", async () => {
    const { page, watch } = await watched()
    emitAll(page, [{ event: "request", payload: navigation(NEXT) }, loaded])
    expect(urlsOf(watch)).toEqual([URL, NEXT])
    expect(watch.underWay).toBe(watch.navigations[1])
  })

  test("is still under way after a load that came while its redirect's request had not ended", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      { event: "request", payload: navigation(`${NEXT}/there`, { from: first }) },
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([URL, NEXT])
    expect(watch.underWay?.url).toBe(NEXT)
  })

  test("keeps a load with no request before every one still on its way, and after the others", async () => {
    const { page, watch } = await watched()
    const before = navigation(`${URL}before`)
    emitAll(page, [
      { event: "request", payload: before },
      { event: "requestfinished", payload: before },
      loaded,
      { event: "request", payload: navigation(NEXT) },
      { event: "request", payload: navigation(LATER) },
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([`${URL}before`, URL, NEXT, LATER])
    expect(watch.underWay).toBe(watch.navigations[3])
  })

  test("is not taken for the document of a later load once a later navigation's document has loaded", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER)
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      { event: "request", payload: second },
      { event: "requestfinished", payload: second },
      loaded,
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([NEXT, LATER, URL])
    expect(watch.underWay).toBeUndefined()
  })

  test.each([
    ["a child frame", navigation(NEXT, { frame: CHILD_FRAME })],
    ["a request that is no navigation", fakeRequest(NEXT, { kind: "script" })],
  ])("is none for %s", async (_what, request) => {
    const { page, watch } = await watched()
    emitAll(page, [
      { event: "request", payload: request },
      { event: "requestfinished", payload: request },
    ])
    expect(watch.navigations).toEqual([])
    expect(watch.underWay).toBeUndefined()
  })

  test("is listed as over, at the page's address, for a load that came with no request", async () => {
    const { page, watch } = await watched()
    emitAll(page, [said, loaded])
    expect(watch.navigations).toEqual([
      { ...FIRST, own: false, url: URL, again: false, held: { ...NOTHING_HELD, console: 1 } },
    ])
    expect(watch.underWay).toBeUndefined()
  })

  test("is the loader's own only when it is the first that came with a request", async () => {
    const { page, watch } = await watched()
    emitAll(page, [
      { event: "request", payload: navigation(NEXT) },
      { event: "request", payload: navigation(LATER) },
    ])
    expect(watch.navigations.map(({ own }) => own)).toEqual([true, false])
  })

  test("is the loader's own after a document listed with no request, which is not", async () => {
    const { page, watch } = await watched()
    emitAll(page, [loaded, { event: "request", payload: navigation(NEXT) }])
    expect(watch.navigations.map(({ own }) => own)).toEqual([false, true])
  })

  test("is not the loader's own after one that was taken back", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT, { error: "net::ERR_ABORTED" })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfailed", payload: first },
      { event: "request", payload: navigation(LATER) },
    ])
    expect(watch.navigations.map(({ own }) => own)).toEqual([false])
  })

  test("holds the address and status of its latest answer, replaced after a redirect", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "response", payload: fakeResponse(NEXT, 302, first) },
    ])
    expect(watch.navigations[0]!.answer).toEqual({ url: NEXT, status: 302 })
    emitAll(page, [
      { event: "request", payload: second },
      { event: "response", payload: fakeResponse(LATER, 404, second) },
    ])
    expect(watch.navigations[0]!.answer).toEqual({ url: LATER, status: 404 })
  })
})
