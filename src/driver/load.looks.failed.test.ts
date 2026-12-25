import { describe, expect, test } from "bun:test"
import type { Emission } from "./library.testing"
import { ENDS_IN_MS, MARGIN_MS, didNotLoad, loadEndingLater, loadGoingOnAt, navigated } from "./load.looks.testing"
import {
  LATER,
  NEXT,
  OWN_LOAD,
  RESET,
  answers,
  arrives,
  asks,
  fails,
  loadEmittingLater,
  loaded,
  navigation,
  step,
} from "./navigation.testing"

describe("a navigation that is under way as the loader looks", () => {
  /** A navigation that fails with no document, one whose document is cut short, and one the page takes back. */
  const failing = navigation(NEXT, { error: RESET })
  const cut = navigation(NEXT, { error: "net::ERR_CONTENT_LENGTH_MISMATCH" })
  const back = navigation(LATER, { error: "net::ERR_ABORTED" })

  test("is a failed load, and not warmed up, when its request fails as it is waited for as the page is ready", async () => {
    const { reply, evaluations, elapsed } = await loadEndingLater(
      { events: OWN_LOAD, afterLoad: [asks(failing)] },
      [fails(failing)],
      { warm_up: true, steps: [step] },
    )
    expect(elapsed).toBeGreaterThanOrEqual(ENDS_IN_MS - MARGIN_MS)
    expect(reply).toMatchObject({ ...didNotLoad, ready: { warmed: false } })
    expect(evaluations).toBe(0)
  })

  test.each<[string, Emission[][]]>([
    ["just before", [[fails(cut), fails(back)]]],
    ["after", [[fails(back)], [fails(cut)]]],
  ])("is navigated, not failed, when its document is cut short %s the other one is taken back", async (_at, later) => {
    let evaluations = 0
    const reply = await loadEmittingLater(
      (emitIn) => {
        later.forEach((emissions, index) => void emitIn((index + 1) * ENDS_IN_MS, emissions))
        return {
          events: OWN_LOAD,
          afterLoad: [asks(cut), answers(cut), arrives(NEXT), asks(back)],
          evaluate: () => (evaluations += 1),
        }
      },
      { warm_up: true, steps: [step] },
      {},
    )
    expect(reply).toMatchObject({ ...navigated, ready: { warmed: false } })
    expect(evaluations).toBe(0)
  })

  test.each<[string, Emission[]]>([
    ["has loaded", [fails(failing), loaded, fails(back)]],
    ["has not loaded yet", [fails(failing), fails(back)]],
  ])("is a failed load when it stays where one failed meanwhile, whose error page %s", async (_how, later) => {
    const { reply, evaluations } = await loadEndingLater(
      { events: OWN_LOAD, afterLoad: [asks(failing), asks(back)] },
      later,
      { steps: [step] },
    )
    expect(reply).toMatchObject(didNotLoad)
    expect(evaluations).toBe(0)
  })

  test("is a failed load, with no later step, when its request fails as a step is to start", async () => {
    const { reply, evaluations, elapsed } = await loadGoingOnAt(0, asks(failing), [fails(failing)])
    expect(elapsed).toBeGreaterThanOrEqual(ENDS_IN_MS - MARGIN_MS)
    expect(reply).toMatchObject(didNotLoad)
    expect(evaluations).toBe(1)
  })

  test("is a failed load when its request fails once the last step has ended", async () => {
    const { reply } = await loadGoingOnAt(1, asks(failing), [fails(failing)])
    expect(reply).toMatchObject(didNotLoad)
  })
})
