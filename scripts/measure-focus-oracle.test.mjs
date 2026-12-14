import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { MAX_STOPS, REST_SHOTS, REST_WAIT_MS, VIEWPORTS, atRest, viewportOf } from "./measure-focus-oracle.mjs"
import { CHECK_STOP_LIMIT, MIN_PIXELS } from "./measure-focus-judge.mjs"

/** The source that holds the check's default viewports. */
const VIEWPORT_SOURCE = new URL("../src/core/page/viewport.ts", import.meta.url)
/** The source that holds the check's limit of stops. */
const FOCUS_SOURCE = new URL("../src/core/page/checks/focus.script.ts", import.meta.url)

test("VIEWPORTS is the list the check takes when a call names none", () => {
  const literal = /DEFAULT_VIEWPORTS: readonly string\[\] = (\[[^\]]*\])/.exec(readFileSync(VIEWPORT_SOURCE, "utf8"))[1]
  expect(JSON.parse(literal)).toEqual(VIEWPORTS)
})

test("CHECK_STOP_LIMIT is the number of stops the check's walk visits at most", () => {
  const limit = /export const MAX_STOPS = (\d+)/.exec(readFileSync(FOCUS_SOURCE, "utf8"))[1]
  expect(Number(limit)).toBe(CHECK_STOP_LIMIT)
})

test("the oracle presses Tab more often than the check visits stops", () => {
  expect(MAX_STOPS).toBeGreaterThan(CHECK_STOP_LIMIT)
})

describe("atRest", () => {
  /** Shots numbered 1, 2, ...; `counts[n]` is how many pixels shot n + 2 differs from the shot before it. */
  function run(counts) {
    let taken = 0
    const waits = []
    const compared = []
    const deps = {
      take: async () => (taken += 1),
      differing: async (one, other) => {
        compared.push([one, other])
        return counts[other - 2] ?? counts.at(-1)
      },
      wait: async (ms) => waits.push(ms),
    }
    return atRest(deps).then((result) => ({ ...result, waits, compared }))
  }

  test("is at rest at once when the second shot is within noise of the first, and waits for nothing", async () => {
    expect(await run([0])).toMatchObject({ image: 2, shots: 2, moving: false, waits: [] })
    expect(await run([MIN_PIXELS - 1])).toMatchObject({ image: 2, shots: 2, moving: false })
  })

  test("waits and shoots again until two shots in a row agree, and images the last one", async () => {
    const result = await run([900, 40, MIN_PIXELS, 0])
    expect(result).toMatchObject({ image: 5, shots: 5, moving: false })
    expect(result.waits).toEqual([REST_WAIT_MS, REST_WAIT_MS, REST_WAIT_MS])
    expect(result.compared.map(([one, other]) => [one, other])).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
    ])
  })

  test("rests at the fourth shot when the third comparison is the first within noise", async () => {
    expect(await run([900, 900, 4])).toMatchObject({ image: 4, shots: 4, moving: false })
  })

  test("is moving after REST_SHOTS shots that never agreed, and images the last", async () => {
    const never = await run([1000])
    expect(never).toMatchObject({ image: REST_SHOTS, shots: REST_SHOTS, moving: true })
    expect(never.waits).toHaveLength(REST_SHOTS - 2)
    expect(await run([MIN_PIXELS])).toMatchObject({ shots: REST_SHOTS, moving: true })
  })

  test("does not take shots that cannot be compared for agreeing ones", async () => {
    const take = async () => 1
    const result = await atRest({ take, differing: async () => null, wait: async () => {} })
    expect(result).toMatchObject({ shots: REST_SHOTS, moving: true })
  })
})

describe("viewportOf", () => {
  test("reads the size and whether the device is a touch device", () => {
    expect(viewportOf("1440x900")).toEqual({ width: 1440, height: 900, touch: false })
    expect(viewportOf("375x812-touch")).toEqual({ width: 375, height: 812, touch: true })
  })

  test.each(["1440", "1440x900-Touch", " 1440x900", "axb"])("rejects %s", (label) => {
    expect(() => viewportOf(label)).toThrow("not a viewport")
  })
})
