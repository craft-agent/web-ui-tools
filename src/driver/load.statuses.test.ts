import { describe, expect, test } from "bun:test"
import { MAX_ENTRIES } from "../core/page/protocol"
import { MAIN_FRAME, fakeRequest, fakeResponse, type Emission } from "./library.testing"
import { LATER, NEXT, OWN_LOAD, load, loaded, navigation, step } from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

/** A navigation whose document answered with the status, arrived at the address and loaded. */
function answered(url: string, status: number, arrivesAt: string = url): Emission[] {
  const request = navigation(url)
  return [
    { event: "request", payload: request },
    { event: "response", payload: fakeResponse(url, status, request) },
    { event: "framenavigated", payload: MAIN_FRAME, url: arrivesAt },
    { event: "requestfinished", payload: request },
    loaded,
  ]
}

describe("the statuses of the documents a page went on to", () => {
  test("name the address of one that answered with an HTTP error before the page was read", async () => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: answered(NEXT, 404) })
    expect(reply).toMatchObject({
      outcome: "loaded",
      status: 200,
      went_on_statuses: [{ url: NEXT, status: 404 }],
      http_failures: [],
    })
  })

  test("name the address the document arrived at, with its fragment", async () => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: answered(NEXT, 404, `${NEXT}#top`) })
    expect(reply.went_on_statuses).toEqual([{ url: `${NEXT}#top`, status: 404 }])
  })

  test("hold none for a document that answered without one", async () => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: answered(NEXT, 200) })
    expect(reply.went_on_statuses).toEqual([])
  })

  test("leave out the load's own, which is its status", async () => {
    const request = navigation(URL)
    const response = fakeResponse(URL, 404, request)
    const { reply } = await load({
      events: [
        { event: "request", payload: request },
        { event: "response", payload: response },
      ],
      response,
    })
    expect(reply).toMatchObject({ status: 404, went_on_statuses: [] })
  })

  test("keep one the page went on from", async () => {
    const { reply } = await load({ events: OWN_LOAD, afterLoad: [...answered(NEXT, 500), ...answered(LATER, 200)] })
    expect(reply.went_on_statuses).toEqual([{ url: NEXT, status: 500 }])
  })

  test("leave out one whose request failed", async () => {
    const request = navigation(NEXT, { error: "net::ERR_CONTENT_DECODING_FAILED" })
    const { reply } = await load({
      events: OWN_LOAD,
      afterLoad: [
        { event: "request", payload: request },
        { event: "response", payload: fakeResponse(NEXT, 500, request) },
        { event: "requestfailed", payload: request },
        ...answered(LATER, 200),
      ],
    })
    expect(reply.went_on_statuses).toEqual([])
  })

  test("end before the navigation that did not load", async () => {
    const request = navigation(LATER, { error: "net::ERR_EMPTY_RESPONSE" })
    const { reply } = await load({
      events: OWN_LOAD,
      afterLoad: [
        ...answered(NEXT, 404),
        { event: "request", payload: request },
        { event: "requestfailed", payload: request },
      ],
    })
    expect(reply).toMatchObject({ outcome: "load_failed", went_on_statuses: [{ url: NEXT, status: 404 }] })
  })

  test("end before the navigation that took a navigated page", async () => {
    const { reply } = await load(
      {
        events: OWN_LOAD,
        afterLoad: answered(NEXT, 404),
        evaluating: () => answered(LATER, 500),
        evaluate: () => 1,
      },
      { steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", went_on_statuses: [{ url: NEXT, status: 404 }] })
  })

  test("leave out a document that arrives once the last step has ended", async () => {
    const { reply } = await load(
      { events: OWN_LOAD, atClose: answered(NEXT, 404), evaluate: () => 1 },
      { steps: [step] },
    )
    expect(reply.went_on_statuses).toEqual([])
  })

  test("are cut to the most a reply holds, and the rest counted", async () => {
    const pages = Array.from({ length: MAX_ENTRIES + 2 }, (_, index) => answered(`${NEXT}/${index}`, 404))
    const { reply } = await load({ events: OWN_LOAD, afterLoad: pages.flat() })
    expect(reply.went_on_statuses).toHaveLength(MAX_ENTRIES)
    expect(reply.cut).toEqual({ went_on_statuses: 2 })
  })
})

describe("the address of a load", () => {
  test("is where its own document arrived, its fragment included", async () => {
    const at = `${URL}#top`
    const { reply } = await load({ events: answered(URL, 200, at), url: at })
    expect(reply).toMatchObject({ status: 200, final_url: at })
  })

  test("stays that, with its own status, when the page is at another once its navigation returned", async () => {
    const response = fakeResponse(URL, 404, fakeRequest(URL, { navigation: true }))
    const { reply } = await load({ events: answered(URL, 404), response, url: NEXT })
    expect(reply).toMatchObject({ status: 404, final_url: URL, redirected_to: NEXT })
  })

  test("is still its own after a document that came with no request, and its status is not listed again", async () => {
    const response = fakeResponse(URL, 404, fakeRequest(URL, { navigation: true }))
    const { reply } = await load({ events: [loaded, ...answered(URL, 404)], response, url: NEXT })
    expect(reply).toMatchObject({ status: 404, final_url: URL, went_on_statuses: [] })
  })

  test("is the page's when no event told of its own navigation", async () => {
    const { reply } = await load({ url: NEXT })
    expect(reply).toMatchObject({ final_url: NEXT, redirected_to: NEXT })
  })
})
