import { describe, expect, test } from "bun:test"
import { CHILD_FRAME, fakeClock, type Emission, type PageScript } from "./library.testing"
import {
  KEPT_BEFORE,
  NEXT,
  SHORT_PAGE_TIME,
  WENT_ON,
  arrivesThere,
  begins,
  finishes,
  keptOf,
  load,
  loaded,
  navigation,
  next,
  shows,
  starts,
  step,
  took,
} from "./navigation.testing"
import { PAGE_URL as URL } from "./request.testing"

/** A navigation to `NEXT` whose document arrives. */
const goesThere: Emission[] = [begins, ...arrivesThere]

describe("a page that goes on while it is read", () => {
  test("is navigated when it is on its way as its first step is to start: no step runs, and its own status stays", async () => {
    const { reply, page } = await load(
      { afterLoad: [begins], urlAfterLoad: `${URL}pushed` },
      { steps: [step, step] },
      SHORT_PAGE_TIME,
    )
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: WENT_ON,
      status: 200,
      final_url: URL,
      redirected_to: null,
      steps: [],
    })
    expect(page.evaluated).toEqual([])
  })

  test("is not warmed up then", async () => {
    const { reply, page } = await load({ afterLoad: [begins] }, { warm_up: true }, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({ outcome: "navigated", ready: { selector: null, quiet: true, warmed: false } })
    expect(page.evaluated).toEqual([])
  })

  test("is navigated when it went on during the warm-up: no step runs", async () => {
    const { reply, page } = await load(
      { evaluating: (call) => (call === 0 ? goesThere : []), evaluate: () => 1 },
      { warm_up: true, steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
    expect(page.evaluated).toHaveLength(1)
  })

  test("is navigated when it went on while a step ran: no later step runs and no step's result is kept", async () => {
    const { reply, page } = await load(
      { evaluating: (call) => (call === 0 ? goesThere : []), evaluate: () => 1 },
      { steps: [step, step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
    expect(page.evaluated).toHaveLength(1)
  })

  test("is navigated when it went on during its last step", async () => {
    const { reply } = await load(
      { evaluating: (call) => (call === 1 ? goesThere : []), evaluate: () => 1 },
      { steps: [step, step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", steps: [] })
  })

  test("is navigated when another document loaded with no request while a step ran, and names its address", async () => {
    const { reply, page } = await load(
      {
        evaluating: (call) => (call === 0 ? [loaded] : []),
        urlWhileEvaluating: () => "about:blank",
        evaluate: () => 1,
      },
      { steps: [step, step] },
    )
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: "The page went on to about:blank while it was read.",
      steps: [],
    })
    expect(page.evaluated).toHaveLength(1)
  })

  test("is navigated to a document with no request after a navigation that another replaced before it loaded", async () => {
    const own = navigation(URL)
    const { reply } = await load(
      {
        events: [
          { event: "request", payload: own },
          { event: "requestfinished", payload: own },
          begins,
          finishes,
          loaded,
        ],
        evaluating: (call) => (call === 0 ? [loaded] : []),
        urlWhileEvaluating: () => "about:blank",
        evaluate: () => 1,
      },
      { steps: [step] },
    )
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: "The page went on to about:blank while it was read.",
      steps: [],
    })
  })

  test("is still on its way after a document with no request loaded", async () => {
    const { reply } = await load({ afterLoad: [begins, loaded] }, {}, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON })
  })

  test("says that it loaded its address again when that is where it went", async () => {
    const { reply } = await load({ afterLoad: [starts(URL)] }, {}, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: "The page loaded its address again while it was read.",
    })
  })

  test("names the first request's address when the navigation was redirected", async () => {
    const redirected: Emission = {
      event: "request",
      payload: navigation("http://localhost:3000/there", { from: next }),
    }
    const { reply } = await load({ afterLoad: [begins, finishes, redirected] }, {}, SHORT_PAGE_TIME)
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON })
  })

  test("is on its way until the document it goes to has loaded", async () => {
    const { reply } = await load({ afterLoad: [begins, finishes] }, {}, SHORT_PAGE_TIME)
    expect(reply.outcome).toBe("navigated")
  })

  test.each<[string, PageScript]>([
    ["the other document had loaded before it was read", { afterLoad: [begins, finishes, loaded] }],
    [
      "it took the navigation back",
      {
        afterLoad: [
          { event: "request", payload: took },
          { event: "requestfailed", payload: took },
        ],
      },
    ],
    ["it went on after its last step", { atClose: [begins] }],
    [
      "a child frame of it went on",
      { afterLoad: [{ event: "request", payload: navigation(NEXT, { frame: CHILD_FRAME }) }] },
    ],
  ])("is loaded, with its step's result, when %s", async (_when, script) => {
    const { reply } = await load({ ...script, evaluate: () => 7 }, { steps: [step] })
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([{ ok: true, kind: "evaluate", value: 7 }])
  })

  test.each<[string, Emission[], Parameters<typeof load>[2]]>([
    ["is still on its way", [], SHORT_PAGE_TIME],
    ["has arrived", [finishes, loaded], {}],
  ])("names it and keeps what was shown until it started, when the first navigation %s", async (_, rest, env) => {
    const { reply } = await load(
      { evaluating: () => [...shows("before"), begins, ...rest, ...shows("after")], evaluate: () => 1 },
      { steps: [step] },
      env,
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON })
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  const outside = starts("https://elsewhere.example/landing")

  test.each<[string, Emission[]]>([
    ["before", [outside, begins]],
    ["after", [begins, outside]],
  ])("is blocked, not navigated, when it also left the rule %s it went on", async (_order, afterLoad) => {
    const { reply } = await load({ afterLoad }, { steps: [step] })
    expect(reply).toMatchObject({
      outcome: "redirect_blocked",
      detail: "The page went to elsewhere.example, which is outside the allowed hosts.",
      steps: [],
    })
  })

  test("is out of time, not navigated, when the run's time ran out before its steps", async () => {
    const clock = fakeClock()
    const { reply } = await load(
      { afterLoad: [begins], during: () => clock.advance(5_000) },
      { steps: [step] },
      { now: clock.now, deadline: 5_000 },
    )
    expect(reply).toMatchObject({ outcome: "time_limit", steps: [] })
  })

  test("is a failed load when its selector did not appear, even while it is on its way", async () => {
    const { reply } = await load({ afterLoad: [begins], selector: false }, { wait_for: "main h1" })
    expect(reply).toMatchObject({
      outcome: "load_failed",
      detail: "The selector did not appear within the page's time.",
    })
  })
})
