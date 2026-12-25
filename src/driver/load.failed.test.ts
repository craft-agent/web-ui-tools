import { describe, expect, test } from "bun:test"
import { MAIN_FRAME, fakeClock, fakeResponse, timeoutError, type Emission, type PageScript } from "./library.testing"
import {
  DID_NOT_LOAD,
  KEPT_BEFORE,
  LATER,
  NEXT,
  OWN_LOAD,
  RESET,
  SHORT_PAGE_TIME,
  WENT_ON,
  begins,
  keptOf,
  load,
  loadEmittingLater,
  loaded,
  navigation,
  shows,
  step,
} from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

const ERROR_PAGE = "chrome-error://chromewebdata/"

const failing = navigation(NEXT, { error: RESET })
const asks: Emission = { event: "request", payload: failing }
const fails: Emission = { event: "requestfailed", payload: failing }
const errorPage: Emission[] = [{ event: "framenavigated", payload: MAIN_FRAME, url: ERROR_PAGE }, loaded]
const goneNowhere: Emission[] = [asks, fails, ...errorPage]

describe("a page that went on to an address that did not load", () => {
  test("is a failed load that says so, with no step or warm-up, and its own status and address", async () => {
    const { reply, page } = await load(
      { events: OWN_LOAD, afterLoad: goneNowhere },
      { warm_up: true, steps: [step, step] },
    )
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: DID_NOT_LOAD,
      status: 200,
      final_url: URL,
      redirected_to: null,
      ready: { selector: null, quiet: true, warmed: false },
      steps: [],
    })
    expect(page.evaluated).toEqual([])
  })

  const undecoded = "net::ERR_CONTENT_DECODING_FAILED"
  const decoding = navigation(NEXT, { error: undecoded })
  const cutShort: Emission[] = [
    { event: "request", payload: decoding },
    { event: "response", payload: fakeResponse(NEXT, 200, decoding) },
    { event: "framenavigated", payload: MAIN_FRAME, url: NEXT },
    { event: "requestfailed", payload: decoding },
  ]

  test.each<[string, Emission[], string]>([
    ["its error page has loaded", goneNowhere, RESET],
    ["its error page has not loaded yet", [asks, fails], RESET],
    ["its body failed after its answer and it never loads", cutShort, undecoded],
  ])("keeps what was shown until that navigation started, when %s", async (_when, went, error) => {
    const { reply } = await load(
      { events: OWN_LOAD, afterLoad: [...shows("before"), ...went, ...shows("after")] },
      { warm_up: true, steps: [step] },
    )
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: `The page went on to an address that did not load: ${error} at ${NEXT}`,
      steps: [],
    })
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  test("names the address that failed, then the one a redirect led from", async () => {
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first, error: RESET })
    const { reply } = await load({
      events: OWN_LOAD,
      afterLoad: [
        { event: "request", payload: first },
        { event: "request", payload: second },
        { event: "requestfailed", payload: second },
      ],
    })
    expect(reply.detail).toBe(
      `The page went on to an address that did not load: ${RESET} at ${LATER}, reached from ${NEXT}`,
    )
  })

  test("says that, not that its selector did not appear, once the selector was awaited", async () => {
    const { reply, page } = await load(
      { events: OWN_LOAD, selecting: goneNowhere, selector: false },
      { wait_for: "main h1" },
    )
    expect(reply).toMatchObject({ outcome: "load_failed", detail: DID_NOT_LOAD, ready: { selector: "missing" } })
    expect(page.selectors).toHaveLength(1)
  })

  test("says that when the navigation of the load itself then timed out", async () => {
    const { reply } = await load({ events: [...OWN_LOAD, ...shows("before"), ...goneNowhere], error: timeoutError() })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: DID_NOT_LOAD,
      status: null,
      final_url: null,
      redirected_to: null,
    })
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  test("says that when the load before the error page's own was taken for the failed navigation", async () => {
    const { reply, page } = await load(
      { events: OWN_LOAD.slice(0, 2), afterLoad: [asks, fails, loaded, ...errorPage] },
      { warm_up: true, steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "load_failed", detail: DID_NOT_LOAD, steps: [] })
    expect(page.evaluated).toEqual([])
  })

  test("is blocked, with nothing cut, when the address is outside the rule", async () => {
    const outside = navigation("https://elsewhere.example/", { error: "net::ERR_TUNNEL_CONNECTION_FAILED" })
    const { reply } = await load({
      events: OWN_LOAD,
      afterLoad: [
        { event: "request", payload: outside },
        { event: "requestfailed", payload: outside },
        ...shows("after"),
      ],
    })
    expect(reply).toMatchObject({
      outcome: "redirect_blocked",
      detail: "The page went to elsewhere.example, which is outside the allowed hosts.",
    })
    expect(reply.console.map(({ text }) => text)).toEqual(["after"])
  })

  test("is out of time when the run's time ran out too, with nothing cut", async () => {
    const clock = fakeClock()
    const { reply } = await load(
      { events: OWN_LOAD, afterLoad: [...goneNowhere, ...shows("after")], during: () => clock.advance(5_000) },
      {},
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply).toMatchObject({ outcome: "time_limit", detail: "The run's time was up.", redirected_to: null })
    expect(reply.console.map(({ text }) => text)).toEqual(["after"])
  })

  test.each<[string, PageScript]>([
    ["during the warm-up", { evaluating: (call) => (call === 0 ? goneNowhere : []) }],
    ["during a step", { evaluating: (call) => (call === 1 ? goneNowhere : []) }],
  ])("is a failed load as well when the navigation started %s", async (_when, script) => {
    const { reply } = await load({ ...script, events: OWN_LOAD, evaluate: () => 1 }, { warm_up: true, steps: [step] })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: DID_NOT_LOAD,
      status: 200,
      final_url: URL,
      redirected_to: null,
      steps: [],
    })
  })

  test("names the address a redirect led to when the navigation started during a step", async () => {
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first, error: RESET })
    const redirected: Emission[] = [
      { event: "request", payload: first },
      { event: "request", payload: second },
      { event: "requestfailed", payload: second },
    ]
    const { reply } = await load(
      { events: OWN_LOAD, evaluating: (call) => (call === 1 ? redirected : []), evaluate: () => 1 },
      { warm_up: true, steps: [step] },
    )
    expect(reply.detail).toBe(
      `The page went on to an address that did not load: ${RESET} at ${LATER}, reached from ${NEXT}`,
    )
  })

  test("is navigated, not failed, when the document that arrived during a step is cut short", async () => {
    const { reply } = await load(
      { events: OWN_LOAD, evaluating: (call) => (call === 1 ? cutShort : []), evaluate: () => 1 },
      { warm_up: true, steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
  })

  test("is loaded when the page took the navigation back", async () => {
    const takenBack = navigation(NEXT, { error: "net::ERR_ABORTED" })
    const { reply } = await load(
      {
        events: OWN_LOAD,
        afterLoad: [
          { event: "request", payload: takenBack },
          { event: "requestfailed", payload: takenBack },
        ],
        evaluate: () => 7,
      },
      { steps: [step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test("is a failed load when the navigation it started since ended with no other document", async () => {
    const back = navigation(LATER, { error: "net::ERR_ABORTED" })
    let evaluations = 0
    const reply = await loadEmittingLater(
      (emitIn) => {
        void emitIn(20, [{ event: "requestfailed", payload: back }])
        return {
          events: OWN_LOAD,
          afterLoad: [...goneNowhere, { event: "request", payload: back }],
          evaluate: () => (evaluations += 1),
        }
      },
      { warm_up: true, steps: [step] },
      {},
    )
    expect(reply).toMatchObject({ outcome: "load_failed", detail: DID_NOT_LOAD, ready: { warmed: false }, steps: [] })
    expect(evaluations).toBe(0)
  })

  test("is navigated, not failed for the earlier one, when the page is on its way to another since", async () => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: [...goneNowhere, begins] }, {}, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON })
  })
})
