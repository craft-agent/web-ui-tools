import { describe, expect, test } from "bun:test"
import { fakeClock, type Emission } from "./library.testing"
import {
  ENDS_IN_MS,
  MARGIN_MS,
  loadEndingLater,
  loadGoingOnAt,
  navigated,
  result,
  twoSteps,
} from "./load.looks.testing"
import {
  KEPT_BEFORE,
  LATER,
  OWN_LOAD,
  answers,
  arrivesThere,
  asks,
  begins,
  fails,
  keptOf,
  load,
  loadEmittingLater,
  navigation,
  shows,
  step,
  took,
} from "./navigation.testing"

/** A page's time short enough for a test to wait out, and one a later event comes well within. */
const PAGE_TIME_MS = 50
const AMPLE_PAGE_TIME_MS = 150
/** A run's time short enough for a test to wait out. */
const RUN_TIME_MS = 40
/**
 * How long a step holds with a navigation listed, which is most of `AMPLE_PAGE_TIME_MS`, and how long after it was
 * asked for the page takes that one back: past that page's time, and well short of one counted anew from the end of
 * the step.
 */
const HELD_MS = 120
const TAKEN_BACK_MS = 200

/** What the browser tells as a navigation ends with no other document: one the page takes back, and a download. */
const takenBack: Emission[] = [fails(took)]
const downloaded: Emission[] = [answers(took), fails(took)]

describe("a navigation that is under way as the loader looks", () => {
  test.each<[string, Emission[]]>([
    ["takes it back", takenBack],
    ["is answered with a download", downloaded],
  ])("is waited for as the page is ready, and the page is read when it %s", async (_how, later) => {
    const { reply } = await loadEndingLater({ afterLoad: [asks(took)] }, later, { warm_up: true, steps: [step] })
    expect(reply).toMatchObject({ outcome: "loaded", ready: { warmed: true }, steps: [result(7)] })
  })

  test("is navigated, and not warmed up, when the other document arrives as the page is ready", async () => {
    const { reply, evaluations, elapsed } = await loadEndingLater(
      { afterLoad: [...shows("before"), begins, ...shows("after")] },
      arrivesThere,
      { warm_up: true, steps: [step] },
    )
    expect(elapsed).toBeGreaterThanOrEqual(ENDS_IN_MS - MARGIN_MS)
    expect(reply).toMatchObject({ ...navigated, ready: { warmed: false } })
    expect(evaluations).toBe(0)
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  test("is navigated once the page has been on its way for the page's time, and not before", async () => {
    const started = performance.now()
    const { reply, page } = await load(
      { afterLoad: [begins] },
      { warm_up: true, steps: [step] },
      { pageTimeoutMs: PAGE_TIME_MS },
    )
    expect(performance.now() - started).toBeGreaterThanOrEqual(PAGE_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject({ ...navigated, ready: { warmed: false } })
    expect(page.evaluated).toEqual([])
  })

  test("is out of time when the run's time is up while it is waited for as the page is ready", async () => {
    const { reply, page } = await load({ afterLoad: [begins] }, { steps: [step] }, { deadline: RUN_TIME_MS })
    expect(reply).toMatchObject({ outcome: "time_limit", detail: "The run's time was up.", steps: [] })
    expect(page.evaluated).toEqual([])
  })

  test("is waited for by a load with no steps", async () => {
    const { reply } = await loadEndingLater({ afterLoad: [asks(took)] }, takenBack)
    expect(reply).toMatchObject({ outcome: "loaded", steps: [] })
  })

  test("is waited for in turn when it takes the place of one as that is taken back", async () => {
    const second = navigation(LATER, { error: "net::ERR_ABORTED" })
    const reply = await loadEmittingLater(
      (emitIn) => {
        void emitIn(ENDS_IN_MS, [fails(took), asks(second)])
        void emitIn(2 * ENDS_IN_MS, [fails(second)])
        return { afterLoad: [asks(took)], evaluate: () => 7 }
      },
      { steps: [step] },
      {},
    )
    expect(reply).toMatchObject({ outcome: "loaded", steps: [result(7)] })
  })

  test("is blocked when one outside the rule takes its place as the page is ready", async () => {
    const outside = navigation("https://elsewhere.example/landing", { error: "net::ERR_TUNNEL_CONNECTION_FAILED" })
    const reply = await loadEmittingLater(
      (emitIn) => {
        void emitIn(ENDS_IN_MS, [fails(took), asks(outside)])
        void emitIn(2 * ENDS_IN_MS, [fails(outside)])
        return { afterLoad: [asks(took)] }
      },
      { steps: [step] },
      {},
    )
    expect(reply).toMatchObject({
      outcome: "redirect_blocked",
      detail: "The page went to elsewhere.example, which is outside the allowed hosts.",
      steps: [],
    })
  })

  test("is navigated when the document it leaves the page at had arrived and not loaded as it was ready", async () => {
    const back = navigation(LATER, { error: "net::ERR_ABORTED" })
    const { reply, evaluations } = await loadEndingLater(
      { events: OWN_LOAD, afterLoad: [begins, ...arrivesThere, asks(back)] },
      [fails(back)],
      { warm_up: true, steps: [step] },
    )
    expect(reply).toMatchObject({ ...navigated, ready: { warmed: false } })
    expect(evaluations).toBe(0)
  })

  test("takes nothing from the time the warm-up has, however long the wait as the page is ready took", async () => {
    const clock = fakeClock()
    const { reply } = await loadEndingLater(
      { afterLoad: [asks(took)] },
      takenBack,
      { warm_up: true, steps: [step] },
      { now: clock.now, pageTimeoutMs: PAGE_TIME_MS },
      () => clock.advance(2 * PAGE_TIME_MS),
    )
    expect(reply).toMatchObject({ outcome: "loaded", ready: { warmed: true }, steps: [result(7)] })
  })

  test("leaves the warm-up no time past the run's, when that was up by the end of the wait", async () => {
    const clock = fakeClock()
    const deadline = 2 * PAGE_TIME_MS
    const { reply, evaluations } = await loadEndingLater(
      { afterLoad: [asks(took)] },
      takenBack,
      { warm_up: true, steps: [step] },
      { now: clock.now, pageTimeoutMs: PAGE_TIME_MS, deadline },
      () => clock.advance(deadline),
    )
    expect(reply).toMatchObject({ outcome: "time_limit", ready: { warmed: false }, steps: [] })
    expect(evaluations).toBe(0)
  })

  test("is waited for as a step is to start, and the step runs when the page takes it back", async () => {
    const { reply, evaluations } = await loadGoingOnAt(0, asks(took), takenBack)
    expect(reply).toMatchObject({ outcome: "loaded", steps: [result(7), result(8)] })
    expect(evaluations).toBe(2)
  })

  test("is navigated, with no later step, when the other document arrives as a step is to start", async () => {
    const { reply, evaluations, elapsed } = await loadGoingOnAt(0, begins, arrivesThere)
    expect(elapsed).toBeGreaterThanOrEqual(ENDS_IN_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(1)
  })

  test("is navigated once the page has been on its way for the page's time as a step is to start", async () => {
    const env = { pageTimeoutMs: PAGE_TIME_MS }
    const { reply, evaluations, elapsed } = await loadGoingOnAt(0, begins, [], env)
    expect(elapsed).toBeGreaterThanOrEqual(PAGE_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(1)
  })

  test("counts the time on its way as one for a wait with a step and a wait as the loader looks", async () => {
    let evaluations = 0
    let began = 0
    const reply = await loadEmittingLater(
      (emitIn) => ({
        evaluating: (call) => (call === 0 ? [asks(took)] : []),
        evaluate: (_expression, call) => {
          evaluations += 1
          if (call > 0) return 8
          began = performance.now()
          void emitIn(TAKEN_BACK_MS, takenBack)
          return emitIn(HELD_MS, []).then(() => 7)
        },
      }),
      { steps: twoSteps },
      { pageTimeoutMs: AMPLE_PAGE_TIME_MS },
    )
    expect(performance.now() - began).toBeGreaterThanOrEqual(AMPLE_PAGE_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(1)
  })

  test("is navigated when the run's time is up while it is waited for as a step is to start", async () => {
    const { reply, evaluations, elapsed } = await loadGoingOnAt(0, begins, [], { deadline: RUN_TIME_MS })
    expect(elapsed).toBeGreaterThanOrEqual(RUN_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(1)
  })

  test("is not waited for again once the run's time was up on it, also when the page then takes it back", async () => {
    const env = { deadline: RUN_TIME_MS }
    // Past the run's time, and short of where a second wait as long would end.
    const { reply, evaluations } = await loadGoingOnAt(0, asks(took), takenBack, env, RUN_TIME_MS + ENDS_IN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(1)
  })

  test("is waited for once the last step has ended, and every result is kept when the page takes it back", async () => {
    const { reply } = await loadGoingOnAt(1, asks(took), takenBack)
    expect(reply).toMatchObject({ outcome: "loaded", steps: [result(7), result(8)] })
  })

  test("is navigated when the other document arrives once the last step has ended", async () => {
    const { reply, elapsed } = await loadGoingOnAt(1, begins, arrivesThere)
    expect(elapsed).toBeGreaterThanOrEqual(ENDS_IN_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
  })

  test("is navigated when the run's time is up while it is waited for once the last step has ended", async () => {
    const { reply, evaluations, elapsed } = await loadGoingOnAt(1, begins, [], { deadline: RUN_TIME_MS })
    expect(elapsed).toBeGreaterThanOrEqual(RUN_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
    expect(evaluations).toBe(2)
  })

  test("is navigated once the page has been on its way for the page's time after its last step", async () => {
    const { reply, elapsed } = await loadGoingOnAt(1, begins, [], { pageTimeoutMs: PAGE_TIME_MS })
    expect(elapsed).toBeGreaterThanOrEqual(PAGE_TIME_MS - MARGIN_MS)
    expect(reply).toMatchObject(navigated)
  })
})
