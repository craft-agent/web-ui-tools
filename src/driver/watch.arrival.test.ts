import { describe, expect, test } from "bun:test"
import { CHILD_FRAME, MAIN_FRAME, fakeResponse, type Emission } from "./library.testing"
import { LATER, NEXT, emitAll, loaded, moveTo, navigation, urlsOf, watched } from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

const framenavigated: Emission = { event: "framenavigated", payload: MAIN_FRAME }
const answers = (request: ReturnType<typeof navigation>): Emission => ({
  event: "response",
  payload: fakeResponse(request.url(), 200, request),
})

describe("a navigation of the main frame", () => {
  test.each([
    ["", LATER],
    [", at an address with a fragment", `${LATER}#top`],
  ])("stays listed, its request ended, when aborted after its document arrived%s", async (_where, address) => {
    const { page, watch } = await watched()
    const first = navigation(LATER, { error: "net::ERR_ABORTED" })
    const second = navigation(NEXT)
    emitAll(page, [{ event: "request", payload: first }, answers(first)])
    await moveTo(page, address)
    emitAll(page, [
      framenavigated,
      { event: "request", payload: second },
      answers(second),
      { event: "requestfailed", payload: first },
    ])
    await moveTo(page, NEXT)
    page.emit(framenavigated)
    expect(urlsOf(watch)).toEqual([LATER, NEXT])
    page.emit(loaded)
    expect(urlsOf(watch)).toEqual([LATER, NEXT])
    expect(watch.underWay).toBe(watch.navigations[1])
  })

  test("arrives though a later one has been answered since, so that a later abort keeps it listed", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT, { error: "net::ERR_ABORTED" })
    const second = navigation(LATER)
    emitAll(page, [
      { event: "request", payload: first },
      answers(first),
      { event: "request", payload: second },
      answers(second),
    ])
    await moveTo(page, NEXT)
    emitAll(page, [framenavigated, { event: "requestfailed", payload: first }])
    expect(urlsOf(watch)).toEqual([NEXT, LATER])
  })

  test("leaves the list when aborted with the page at its address and no response before", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: "net::ERR_ABORTED" })
    page.emit({ event: "request", payload: request })
    await moveTo(page, NEXT)
    emitAll(page, [framenavigated, { event: "requestfailed", payload: request }])
    expect(watch.navigations).toEqual([])
  })

  test("is unanswered again after a redirect, and so leaves the list when aborted", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first, error: "net::ERR_ABORTED" })
    emitAll(page, [{ event: "request", payload: first }, answers(first), { event: "request", payload: second }])
    await moveTo(page, LATER)
    emitAll(page, [framenavigated, { event: "requestfailed", payload: second }])
    expect(watch.navigations).toEqual([])
  })

  test.each<[string, string, Emission[]]>([
    ["no document arrived, as for a download", URL, []],
    ["the old document had changed its own address", `${URL}pushed`, [framenavigated]],
    ["only a child frame went to its address", NEXT, [{ event: "framenavigated", payload: CHILD_FRAME }]],
  ])("leaves the list when aborted after its response and %s", async (_when, address, events) => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: "net::ERR_ABORTED" })
    emitAll(page, [{ event: "request", payload: request }, answers(request)])
    await moveTo(page, address)
    emitAll(page, [...events, { event: "requestfailed", payload: request }])
    expect(watch.navigations).toEqual([])
    expect(watch.underWay).toBeUndefined()
  })

  test.each([
    ["", NEXT],
    [", outside the rule too", "https://elsewhere.example/"],
  ])("leaves the list when its request was aborted%s", async (_where, url) => {
    const { page, watch } = await watched()
    const request = navigation(url, { error: "net::ERR_ABORTED" })
    page.emit({ event: "request", payload: request })
    expect(urlsOf(watch)).toEqual([url])
    page.emit({ event: "requestfailed", payload: request })
    expect(watch.navigations).toEqual([])
    expect(watch.underWay).toBeUndefined()
  })

  test("leaves the list when it was aborted after a later one had started", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT, { error: "net::ERR_ABORTED" })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "request", payload: navigation(LATER) },
      { event: "requestfailed", payload: first },
    ])
    expect(urlsOf(watch)).toEqual([LATER])
    expect(watch.underWay).toBe(watch.navigations[0])
  })

  test("is under way again, until its document has loaded, when a later one is taken back", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { error: "net::ERR_ABORTED" })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "requestfinished", payload: first },
      { event: "request", payload: second },
      { event: "requestfailed", payload: second },
    ])
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(watch.underWay).toBe(watch.navigations[0])
    page.emit(loaded)
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(watch.underWay).toBeUndefined()
  })

  test("arrives with the error page when its request failed for another reason", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: "net::ERR_CONNECTION_REFUSED" })
    emitAll(page, [
      { event: "request", payload: request },
      { event: "requestfailed", payload: request },
    ])
    expect(watch.underWay?.url).toBe(NEXT)
    page.emit(loaded)
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(watch.underWay).toBeUndefined()
  })

  test("lists no document for its error page's load when the load before was taken for it", async () => {
    const { page, watch } = await watched()
    const own = navigation(URL)
    const failing = navigation(NEXT, { error: "net::ERR_CONNECTION_REFUSED" })
    emitAll(page, [
      { event: "request", payload: own },
      { event: "requestfinished", payload: own },
      { event: "request", payload: failing },
      { event: "requestfailed", payload: failing },
      loaded,
      { event: "framenavigated", payload: MAIN_FRAME, url: "chrome-error://chromewebdata/" },
      loaded,
    ])
    expect(urlsOf(watch)).toEqual([URL, NEXT])
    expect(watch.navigations[1]!.failure).toBeDefined()
    expect(watch.underWay).toBeUndefined()
  })
})

describe("the address of a navigation's answer", () => {
  /** A watch whose navigation to `NEXT` was answered and whose document arrived at the address with a fragment. */
  async function arrivedAtFragment() {
    const watching = await watched()
    const request = navigation(NEXT)
    emitAll(watching.page, [{ event: "request", payload: request }, answers(request)])
    await moveTo(watching.page, `${NEXT}#top`)
    watching.page.emit(framenavigated)
    return watching
  }

  test("is the request's once answered, and the page's, fragment included, once its document has arrived", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT)
    emitAll(page, [{ event: "request", payload: request }, answers(request)])
    expect(watch.navigations[0]!.answer).toEqual({ url: NEXT, status: 200 })
    await moveTo(page, `${NEXT}#top`)
    page.emit(framenavigated)
    expect(watch.navigations[0]!.answer).toEqual({ url: `${NEXT}#top`, status: 200 })
  })

  test("stays when the document then changes its own address", async () => {
    const { page, watch } = await arrivedAtFragment()
    await moveTo(page, `${NEXT}#end`)
    page.emit(framenavigated)
    expect(watch.navigations[0]!.answer?.url).toBe(`${NEXT}#top`)
  })

  test("stays when the document of a later navigation arrives", async () => {
    const { page, watch } = await arrivedAtFragment()
    const later = navigation(LATER)
    emitAll(page, [{ event: "request", payload: later }, answers(later)])
    await moveTo(page, `${LATER}#end`)
    page.emit(framenavigated)
    expect(watch.navigations.map(({ answer }) => answer?.url)).toEqual([`${NEXT}#top`, `${LATER}#end`])
  })
})

describe("a navigation whose request failed", () => {
  const reset = "net::ERR_EMPTY_RESPONSE"

  test("says so, with the address and the error, and that it cut no document, when nothing had answered", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: reset })
    page.emit({ event: "request", payload: request })
    expect(watch.navigations[0]!.failure).toBeUndefined()
    page.emit({ event: "requestfailed", payload: request })
    expect(watch.navigations[0]!.failure).toEqual({ url: NEXT, error: reset, cut: false })
  })

  test("says that it cut no document when it failed after its answer and before its document arrived", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: reset })
    emitAll(page, [
      { event: "request", payload: request },
      answers(request),
      { event: "requestfailed", payload: request },
    ])
    expect(watch.navigations[0]!.failure).toEqual({ url: NEXT, error: reset, cut: false })
  })

  test("says that it cut its document when its body failed after its answer and its document arrived", async () => {
    const { page, watch } = await watched()
    const undecoded = "net::ERR_CONTENT_DECODING_FAILED"
    const request = navigation(NEXT, { error: undecoded })
    emitAll(page, [{ event: "request", payload: request }, answers(request)])
    await moveTo(page, NEXT)
    emitAll(page, [framenavigated, { event: "requestfailed", payload: request }])
    expect(watch.navigations[0]!.failure).toEqual({ url: NEXT, error: undecoded, cut: true })
    expect(watch.underWay).toBe(watch.navigations[0])
  })

  test("names the address a redirect led to", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first, error: reset })
    emitAll(page, [
      { event: "request", payload: first },
      { event: "request", payload: second },
      { event: "requestfailed", payload: second },
    ])
    expect(watch.navigations[0]).toMatchObject({ url: NEXT, failure: { url: LATER, error: reset, cut: false } })
  })

  test("says nothing of an abort after its document arrived", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: "net::ERR_ABORTED" })
    emitAll(page, [{ event: "request", payload: request }, answers(request)])
    await moveTo(page, NEXT)
    emitAll(page, [framenavigated, { event: "requestfailed", payload: request }])
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(watch.navigations[0]!.failure).toBeUndefined()
  })
})
