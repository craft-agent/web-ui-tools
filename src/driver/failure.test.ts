import { describe, expect, test } from "bun:test"
import { allowance } from "./failure"
import { settled } from "./navigation.testing"

/** Timers are in whole milliseconds, so one may be over a little early on a finer clock. */
const MARGIN_MS = 5
/** An allowance that is waited out. */
const SHORT_ALLOWED_MS = 30
/** The time of the allowances that are held, a sleep that outlasts it, and how long one runs before it is held. */
const ALLOWED_MS = 200
const PAST_ALLOWED_MS = 250
const RUN_BEFORE_HOLD_MS = 20

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe("an allowance", () => {
  test("is over once it has run for its time", async () => {
    const time = allowance(SHORT_ALLOWED_MS)
    const started = performance.now()
    time.run()
    await time.over
    expect(performance.now() - started).toBeGreaterThanOrEqual(SHORT_ALLOWED_MS - MARGIN_MS)
  })

  test("stands still while held, and is over only once the rest has run", async () => {
    const time = allowance(ALLOWED_MS)
    const started = performance.now()
    time.run()
    await sleep(RUN_BEFORE_HOLD_MS)
    time.hold()
    const used = performance.now() - started
    await sleep(PAST_ALLOWED_MS)
    expect(await settled(time.over)).toBe(false)
    const resumed = performance.now()
    time.run()
    await time.over
    expect(performance.now() - resumed).toBeGreaterThanOrEqual(ALLOWED_MS - used - MARGIN_MS)
  })

  test("does nothing more when told twice to run or to hold", async () => {
    const time = allowance(ALLOWED_MS)
    const started = performance.now()
    time.run()
    time.run()
    await sleep(RUN_BEFORE_HOLD_MS)
    time.hold()
    const used = performance.now() - started
    await sleep(PAST_ALLOWED_MS)
    time.hold()
    expect(await settled(time.over)).toBe(false)
    const resumed = performance.now()
    time.run()
    await time.over
    expect(performance.now() - resumed).toBeGreaterThanOrEqual(ALLOWED_MS - used - MARGIN_MS)
  })

  test("goes on from what it had used when it runs again", async () => {
    const time = allowance(ALLOWED_MS)
    time.run()
    await sleep(150)
    time.hold()
    time.run()
    // The rest is over before this later timer, which the whole time anew would not be.
    expect(await Promise.race([time.over.then(() => "over"), sleep(120).then(() => "not yet")])).toBe("over")
  })
})
