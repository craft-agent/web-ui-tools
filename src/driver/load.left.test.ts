import { describe, expect, test } from "bun:test"
import type { DriverLoad } from "../core/page/protocol"
import { fakeLibrary, loadEnv, type Emission, type PageScript } from "./library.testing"
import { runLoad, type LoadEnv } from "./load"
import {
  KEPT_BEFORE,
  LATER,
  NEXT,
  WENT_ON,
  answers,
  arrives,
  asks,
  begins,
  emitAll,
  fails,
  keptOf,
  load,
  navigation,
  next,
  shows,
  step,
  took,
} from "./navigation.testing"
import { PAGE_URL as URL, driverLoad } from "./request.testing"

/** A page's time short enough for a test to wait out, and an evaluation that outlasts it. */
const PAGE_TIME_MS = 30
const PAST_PAGE_TIME_MS = 60
/** Timers are in whole milliseconds, so one may be over a little early on a finer clock. */
const MARGIN_MS = 5

const RESET = "net::ERR_EMPTY_RESPONSE"
const ABORTED = "net::ERR_ABORTED"
/** The detail of a load whose page went on to `LATER`. */
const WENT_ON_LATER = `The page went on to ${LATER} while it was read.`

const never = () => new Promise<never>(() => {})
const after = (ms: number, value: unknown) => new Promise((resolve) => setTimeout(resolve, ms, value))

/** Has the page emit some milliseconds from now, and gives the moment it did. */
type EmitIn = (ms: number, emissions: Emission[]) => Promise<number>

/** Runs one load as `load` does, on a script that can also have its page emit later. */
function loadEmittingLater(
  script: (emitIn: EmitIn) => PageScript,
  overrides: Partial<DriverLoad>,
  env: Partial<LoadEnv>,
) {
  const emitIn: EmitIn = (ms, emissions) =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve(performance.now())
        emitAll(fakes.browser.contexts[0].pages[0], emissions)
      }, ms)
    })
  const fakes = fakeLibrary({ scripts: { [URL]: script(emitIn) } })
  return runLoad(loadEnv(fakes, env), driverLoad({ url: URL, ...overrides }))
}

describe("a step the page has gone from", () => {
  test("is left once the other document has arrived, and keeps what was shown until it started", async () => {
    const { reply, page } = await load(
      {
        evaluating: () => [...shows("before"), begins, answers(next), arrives(NEXT), ...shows("after")],
        evaluate: never,
      },
      { steps: [step, step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
    expect(page.evaluated).toHaveLength(1)
    expect(keptOf(reply)).toEqual(KEPT_BEFORE)
  })

  test("is left once the navigation's request has failed for another reason than an abort", async () => {
    const failed = navigation(NEXT, { error: RESET })
    const { reply } = await load(
      { evaluating: () => [asks(failed), fails(failed)], evaluate: never },
      { steps: [step] },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
  })

  test("is blocked, not navigated, when the navigation that failed went outside the rule", async () => {
    const outside = navigation("https://elsewhere.example/landing", { error: RESET })
    const { reply } = await load(
      { evaluating: () => [asks(outside), fails(outside)], evaluate: never },
      { steps: [step] },
    )
    expect(reply).toMatchObject({
      outcome: "redirect_blocked",
      detail: "The page went to elsewhere.example, which is outside the allowed hosts.",
      steps: [],
    })
  })

  test("is left once the page has been on its way for the page's time", async () => {
    const { reply } = await load(
      { evaluating: () => [begins], evaluate: never },
      { steps: [step] },
      { pageTimeoutMs: PAGE_TIME_MS },
    )
    expect(reply).toMatchObject({ outcome: "navigated", detail: WENT_ON, steps: [] })
  })

  test("is not left before that, and keeps its result when the page then takes the navigation back", async () => {
    const reply = await loadEmittingLater(
      (emitIn) => ({
        evaluating: () => [asks(took)],
        evaluate: () => {
          void emitIn(30, [fails(took)])
          return after(PAST_PAGE_TIME_MS, 7)
        },
      }),
      { steps: [step] },
      { pageTimeoutMs: 200 },
    )
    expect(reply).toMatchObject({ outcome: "loaded", steps: [{ ok: true, kind: "evaluate", value: 7 }] })
  })

  test("counts only its own time for a navigation that starts late in the load", async () => {
    const reply = await loadEmittingLater(
      (emitIn) => ({
        evaluating: (call) => (call === 1 ? [asks(took)] : []),
        evaluate: (_expression, call) => {
          if (call === 0) return after(120, 7)
          void emitIn(10, [fails(took)])
          return after(30, 8)
        },
      }),
      { steps: [step, step] },
      { pageTimeoutMs: 80 },
    )
    expect(reply).toMatchObject({
      outcome: "loaded",
      steps: [
        { ok: true, kind: "evaluate", value: 7 },
        { ok: true, kind: "evaluate", value: 8 },
      ],
    })
  })

  test("does not start the time anew for a navigation that takes the place of another", async () => {
    const second = navigation(LATER, { error: ABORTED })
    const reply = await loadEmittingLater(
      (emitIn) => ({
        evaluating: () => [asks(took)],
        evaluate: () => {
          void emitIn(60, [asks(second), fails(took)])
          // Past the page's time counted from the first, and short of it counted from the second.
          void emitIn(130, [fails(second)])
          return after(170, 7)
        },
      }),
      { steps: [step] },
      { pageTimeoutMs: 100 },
    )
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: WENT_ON_LATER,
      steps: [],
    })
  })

  test("does not count the time the page stays between two navigations", async () => {
    const pageTimeoutMs = 150
    let began = 0
    let moments: Promise<number[]> | undefined
    const reply = await loadEmittingLater(
      (emitIn) => ({
        evaluating: () => [asks(took)],
        evaluate: () => {
          began = performance.now()
          moments = Promise.all([emitIn(50, [fails(took)]), emitIn(180, [asks(navigation(LATER))])])
          return never()
        },
      }),
      { steps: [step] },
      { pageTimeoutMs },
    )
    const [takenBack, listedAgain] = await moments!
    // What the first navigation left of the page's time, less a margin for the timers' granularity.
    expect(performance.now() - listedAgain).toBeGreaterThanOrEqual(pageTimeoutMs - (takenBack - began) - MARGIN_MS)
    expect(reply).toMatchObject({
      outcome: "navigated",
      detail: WENT_ON_LATER,
      steps: [],
    })
  })

  test.each<[string, Emission[]]>([
    ["the page took the navigation back", [asks(took), fails(took)]],
    ["the page stays", []],
  ])("is not left, and keeps its result past the page's time, when %s", async (_when, events) => {
    const { reply } = await load(
      { evaluating: () => events, evaluate: () => after(PAST_PAGE_TIME_MS, 7) },
      { steps: [step] },
      { pageTimeoutMs: PAGE_TIME_MS },
    )
    expect(reply).toMatchObject({ outcome: "loaded", steps: [{ ok: true, kind: "evaluate", value: 7 }] })
  })
})
