import { describe, expect, test } from "bun:test"
import type { DriverLoadReply } from "../core/page/protocol"
import { MAIN_FRAME, fakeRequest, fakeResponse, type Emission } from "./library.testing"
import {
  KEPT_BEFORE,
  NEXT,
  SHORT_PAGE_TIME,
  WENT_ON,
  begins,
  finishes,
  keptOf,
  load,
  loaded,
  navigation,
  shows,
  starts,
  step,
  took,
} from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

describe("a page that goes on while it is read", () => {
  const another = starts(`${URL}third`)

  test.each<[string, Emission[]]>([
    ["is overtaken by another", [...shows("between"), another]],
    ["has arrived and another is on its way", [finishes, loaded, ...shows("between"), another]],
  ])("names it and keeps what was shown until it started, when the first navigation %s", async (_, rest) => {
    const { reply } = await load(
      { evaluating: () => [...shows("before"), begins, ...rest, ...shows("after")], evaluate: () => 1 },
      { steps: [step] },
      SHORT_PAGE_TIME,
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON })
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  const second = navigation(NEXT, { error: "net::ERR_ABORTED" })
  const arrives: Emission[] = [
    { event: "request", payload: second },
    { event: "response", payload: fakeResponse(NEXT, 200, second) },
    { event: "framenavigated", payload: MAIN_FRAME, url: NEXT },
  ]
  const cutShort: Emission = { event: "requestfailed", payload: second }

  test("keeps the navigation whose body the next one cut, names it and keeps nothing printed after it started", async () => {
    const third = navigation(`${URL}third`)
    const { reply } = await load(
      {
        evaluating: () => [
          ...shows("before"),
          ...arrives,
          ...shows("after"),
          { event: "request", payload: third },
          { event: "response", payload: fakeResponse(third.url(), 200, third) },
          cutShort,
        ],
        evaluate: () => 1,
      },
      { steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
    expect(reply.console.map(({ text }) => text)).toEqual(["before"])
    expect(reply.page_errors).toEqual(["before"])
  })

  test("is navigated when the document it went on to stopped its own loading", async () => {
    const { reply } = await load({ evaluating: () => [...arrives, cutShort], evaluate: () => 1 }, { steps: [step] })
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
  })

  test("is loaded, with every step's result, when it took a navigation back while a step ran", async () => {
    const { reply } = await load(
      {
        evaluating: (call) =>
          call === 0
            ? [
                { event: "request", payload: took },
                { event: "requestfailed", payload: took },
              ]
            : [],
        evaluate: () => 7,
      },
      { steps: [step, step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([
      { ok: true, kind: "evaluate", value: 7 },
      { ok: true, kind: "evaluate", value: 7 },
    ])
  })

  const stopped = { host: "cdn.example", port: 443 }
  const later = { host: "late.example", port: 443 }
  const asks = (kind: string): Emission => ({
    event: "request",
    payload: fakeRequest("https://cdn.example/a", { kind }),
  })
  const proxyRefused = {
    refusedSoFar: [{ ...stopped, count: 1 }],
    refusals: [
      [
        { ...stopped, count: 3 },
        { ...later, count: 1 },
      ],
    ],
  }

  test.each<[DriverLoadReply["outcome"], Emission[], DriverLoadReply["blocked"]]>([
    ["navigated", arrives, [{ ...stopped, count: 1, kinds: ["script"] }]],
    [
      "loaded",
      [],
      [
        { ...stopped, count: 3, kinds: ["image", "script"] },
        { ...later, count: 1, kinds: [] },
      ],
    ],
  ])("says for a %s load what had been refused of its page", async (outcome, between, blocked) => {
    const { reply } = await load(
      { evaluating: () => [asks("script"), ...between, asks("image")], evaluate: () => 1 },
      { steps: [step] },
      {},
      proxyRefused,
    )
    expect(reply.outcome).toBe(outcome)
    expect(reply.blocked).toEqual(blocked)
  })

  test("is loaded, with its step's result, when the document it went on to while its selector was awaited has loaded", async () => {
    const { reply } = await load(
      { selecting: [begins, finishes, loaded], evaluate: () => 7 },
      { wait_for: "main h1", steps: [step] },
    )
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test("is navigated when that document never loads", async () => {
    const { reply } = await load({ selecting: [begins] }, { wait_for: "main h1", steps: [step] }, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
  })

  test("waits for quiet once before the warm-up when it stays, and says how that wait went", async () => {
    // Only the second wait is not quiet: after the warm-up here, and it would be `ready.quiet` had it come before.
    const { reply, page } = await load({ idle: (wait) => wait !== 1 }, { wait_for: "main h1", warm_up: true })
    expect(reply.ready).toEqual({ selector: "found", quiet: true, warmed: true })
    expect(page.idles).toHaveLength(2)
  })

  test("waits for quiet again when it went on while its selector was awaited, and says how that wait went", async () => {
    // Only the first wait is not quiet, so `ready.quiet` can only be the second's.
    const { reply, page } = await load(
      { selecting: [begins, finishes, loaded], idle: (wait) => wait !== 0 },
      { wait_for: "main h1" },
    )
    expect(reply.ready).toEqual({ selector: "found", quiet: true, warmed: false })
    expect(page.idles).toHaveLength(2)
  })

  test("waits for quiet again when a navigation pending as the first wait ran out has loaded once its selector is found", async () => {
    // Only the first wait runs out, so `ready.quiet` can only be the second's.
    const { reply, page } = await load(
      { afterLoad: [begins], selecting: [finishes, loaded], idle: (wait) => wait !== 0, evaluate: () => 7 },
      { wait_for: "main h1", steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "loaded", ready: { selector: "found", quiet: true, warmed: false } })
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
    expect(page.idles).toHaveLength(2)
  })
})
