import { afterEach, describe, expect, test } from "bun:test"
import { Buffer } from "node:buffer"
import { removeTempDirs } from "../../engine/engine.testing"
import { MAX_RESULT_BYTES } from "../../page/limits"
import { invoke } from "../../tool"
import { screenshotCompare } from "../compare"
import { compareArgs, compareSetup, writeBoth } from "./call.testing"

afterEach(removeTempDirs)

/** A name of 250 bytes that JSON writes in about twice that, which every file system takes: a run of quotes, then the index. */
const longName = (kind: string, index: number): string =>
  `${'"'.repeat(240)}${kind}${String(index).padStart(2, "0")}.png`

describe("a result with long names", () => {
  test("is cut to the byte budget, unchanged pairs first, with the counts whole and the cut exact", async () => {
    const setup = await compareSetup()
    for (let index = 0; index < 50; index++) {
      await writeBoth([setup.baseline, setup.current], longName("p", index), 1, 1)
      await writeBoth([setup.baseline], longName("b", index), 1, 1)
      await writeBoth([setup.current], longName("c", index), 1, 1)
    }
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.counts).toEqual({
      changed: 0,
      unchanged: 50,
      only_baseline: 50,
      only_current: 50,
      failed: 0,
      not_run: 0,
    })
    expect(result.pairs.length).toBeLessThan(50)
    expect(result.pairs.length).toBeGreaterThan(0)
    expect(result.cut).toEqual({ pairs: 50 - result.pairs.length })
    expect(result.only_baseline).toHaveLength(50)
    expect(result.only_current).toHaveLength(50)
    expect(result.pairs.map(({ name }) => name)).toEqual(
      Array.from({ length: result.pairs.length }, (_, index) => longName("p", index)),
    )
  })

  test("a small result has no cut", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline, setup.current], "a.png")
    expect(await invoke(screenshotCompare, compareArgs(), setup.ctx)).not.toHaveProperty("cut")
  })
})
