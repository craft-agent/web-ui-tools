import { describe, expect, test } from "bun:test"
import { fakeClock, timeoutError, type Emission } from "./library.testing"
import {
  KEPT_BEFORE,
  LATER,
  NEXT,
  OWN_LOAD,
  answers,
  arrives,
  asks,
  ends,
  fails,
  keptOf,
  load,
  loaded,
  navigation,
  shows,
} from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

const RESET = "net::ERR_EMPTY_RESPONSE"
const UNDECODED = "net::ERR_CONTENT_DECODING_FAILED"
const MISMATCH = "net::ERR_CONTENT_LENGTH_MISMATCH"
const ABORTED = "net::ERR_ABORTED"
const didNotLoad = (failure: string) => `The page did not load: ${failure}`
const wentNowhere = (failure: string) => `The page went on to an address that did not load: ${failure}`

const reset = navigation(URL, { error: RESET })
const undecoded = navigation(URL, { error: UNDECODED })
/** The load's own document is answered and arrives, and its body then fails, so that it never loads. */
const cutShort = (before: Emission[] = []): Emission[] => [
  asks(undecoded),
  answers(undecoded),
  arrives(URL),
  ...before,
  fails(undecoded),
]

describe("a page whose own document did not load", () => {
  test.each<[string, Emission[]]>([
    ["", []],
    [", after a document that came with no request", [loaded]],
  ])("says so once, with the error and the address%s", async (_after, before) => {
    const { reply } = await load({
      events: [...before, asks(reset), fails(reset)],
      error: new Error(`page.goto: ${RESET} at ${URL}`),
    })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: didNotLoad(`${RESET} at ${URL}`),
      status: null,
      final_url: null,
      redirected_to: null,
      steps: [],
      failed_requests: [],
    })
  })

  test("names the address that failed, then the one asked for, when a redirect led from it", async () => {
    const first = navigation(URL)
    const second = navigation(LATER, { from: first, error: RESET })
    const { reply } = await load({
      events: [asks(first), answers(first, 302), asks(second), fails(second)],
      error: new Error(`page.goto: ${RESET} at ${URL}`),
    })
    expect(reply).toMatchObject({
      detail: didNotLoad(`${RESET} at ${LATER}, reached from ${URL}`),
      status: null,
      final_url: null,
      failed_requests: [],
    })
  })

  test.each([
    ["", 0],
    // A popup makes the fake's `goto` yield before it emits its events: the failure comes after the wait for it began.
    [", told of once the navigation is being waited for", 1],
  ])("is not waited for when its body failed after its answer%s", async (_when, popups) => {
    const { reply } = await load({ events: cutShort(), hangs: true, popups })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: didNotLoad(`${UNDECODED} at ${URL}`),
      status: null,
      final_url: URL,
      redirected_to: null,
      failed_requests: [],
    })
  })

  test("gives no status of a document that answered with an HTTP error before its body failed", async () => {
    const { reply } = await load({
      events: [asks(undecoded), answers(undecoded, 500), arrives(URL), fails(undecoded)],
      hangs: true,
    })
    expect(reply).toMatchObject({ detail: didNotLoad(`${UNDECODED} at ${URL}`), status: null, final_url: URL })
  })

  test("names no address it was redirected to when the document there failed after its answer", async () => {
    const first = navigation(URL)
    const second = navigation(LATER, { from: first, error: UNDECODED })
    const { reply } = await load({
      events: [asks(first), answers(first, 302), asks(second), answers(second), arrives(LATER), fails(second)],
      hangs: true,
    })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: didNotLoad(`${UNDECODED} at ${LATER}, reached from ${URL}`),
      status: null,
      final_url: LATER,
      redirected_to: null,
      failed_requests: [],
    })
  })

  test("keeps everything else the page showed", async () => {
    const { reply } = await load({ events: cutShort(shows("before")), hangs: true })
    expect(reply.detail).toBe(didNotLoad(`${UNDECODED} at ${URL}`))
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  test("is said of the document the page went on to before it had loaded, when that one's body failed", async () => {
    const own = navigation(URL)
    const decoding = navigation(NEXT, { error: UNDECODED })
    const { reply } = await load({
      events: [
        asks(own),
        answers(own),
        arrives(URL),
        ends(own),
        asks(decoding),
        answers(decoding),
        arrives(NEXT),
        fails(decoding),
      ],
      hangs: true,
    })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: wentNowhere(`${UNDECODED} at ${NEXT}`),
      status: 200,
      final_url: URL,
      redirected_to: null,
    })
  })

  const onward = navigation(NEXT, { error: RESET })
  const goesNowhere = [asks(onward), fails(onward)]

  test("gives no status of its own document when that one failed too, once the page was on its way", async () => {
    const own = navigation(URL, { error: MISMATCH })
    const { reply } = await load({
      events: [asks(own), answers(own, 500), arrives(URL), asks(onward), fails(own), fails(onward)],
      hangs: true,
    })
    expect(reply).toMatchObject({ detail: wentNowhere(`${RESET} at ${NEXT}`), status: null, final_url: URL })
  })

  test("does not wait for the selector once the page goes on to an address that did not load", async () => {
    const { reply, page } = await load(
      { events: OWN_LOAD, selecting: goesNowhere, selectorHangs: true },
      { wait_for: "main h1" },
    )
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: wentNowhere(`${RESET} at ${NEXT}`),
      ready: { selector: "missing" },
    })
    expect(page.selectors).toHaveLength(1)
  })

  test.each([
    ["never appears", true],
    ["is there at once", false],
  ])("does not wait for a selector that %s when the failure is already known", async (_selector, selectorHangs) => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: goesNowhere, selectorHangs }, { wait_for: "main h1" })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: wentNowhere(`${RESET} at ${NEXT}`),
      ready: { selector: "missing" },
    })
  })

  const aborted = navigation(URL, { error: ABORTED })

  test.each<[string, Emission[], string]>([
    ["of no failure", [asks(navigation(URL))], "page.goto: Download is starting"],
    ["only of an abort", [asks(aborted), fails(aborted)], `page.goto: ${ABORTED} at ${URL}`],
  ])("gives the library's line when the browser told %s", async (_what, events, line) => {
    const { reply } = await load({ events, error: new Error(line) })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: line,
      status: null,
      final_url: null,
      failed_requests: [],
    })
  })

  test("says it was not ready in time when nothing failed", async () => {
    const { reply } = await load({ events: [asks(navigation(URL))], error: timeoutError() })
    expect(reply).toMatchObject({ outcome: "load_failed", detail: "The page was not ready within 30 s." })
  })

  test("keeps its failed request when the page had gone on to a document that loaded", async () => {
    const own = navigation(URL, { error: MISMATCH })
    const onto = navigation(NEXT)
    const { reply } = await load({
      events: [asks(own), answers(own), arrives(URL), asks(onto), fails(own), ends(onto), loaded],
      url: NEXT,
    })
    expect(reply.outcome).toBe("loaded")
    expect(reply.failed_requests).toEqual([{ url: URL, error: MISMATCH, kind: "document" }])
  })

  test("keeps its failed request when the run's time was up, which the detail says instead", async () => {
    const clock = fakeClock()
    const { reply } = await load(
      { events: [asks(reset), fails(reset)], during: () => clock.advance(5_000), hangs: true },
      {},
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply.outcome).toBe("time_limit")
    expect(reply.failed_requests).toEqual([{ url: URL, error: RESET, kind: "document" }])
  })

  test("is blocked, with its own status and address, when it left for a host outside the rule", async () => {
    const own = navigation(URL)
    const outside = navigation("https://elsewhere.example/", { error: "net::ERR_TUNNEL_CONNECTION_FAILED" })
    const { reply } = await load({
      events: [asks(own), answers(own, 404), arrives(URL), asks(outside), fails(outside)],
      hangs: true,
    })
    expect(reply).toMatchObject({ outcome: "redirect_blocked", status: 404, final_url: URL })
  })
})
