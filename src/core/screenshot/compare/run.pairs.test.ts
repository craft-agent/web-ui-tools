import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test"
import * as fs from "node:fs/promises"
import { mkdir, readFile, symlink, truncate, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../../engine/engine.testing"
import { invoke } from "../../tool"
import { screenshotCompare } from "../compare"
import { AT, restoreClock, setClock } from "../screenshot.testing"
import { WHITE, compareArgs, compareSetup, writeBoth, writeShot, type CompareSetup } from "./call.testing"
import { flatImage, pngBytesOf } from "./compare.testing"
import { MAX_IMAGE_BYTES } from "./read"
import type { FailedPair } from "./schemas"

beforeEach(() => setClock(AT))
afterEach(async () => {
  mock.restore()
  restoreClock()
  await removeTempDirs()
})

describe("a pair of different sizes", () => {
  test("gives both sizes and counts the area only one image covers, never the corner neither covers", async () => {
    const setup = await compareSetup()
    await writeShot(setup.baseline, "a.png", flatImage(4, 3, WHITE))
    await writeShot(setup.current, "a.png", flatImage(6, 2, WHITE))
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.pairs).toEqual([
      {
        name: "a.png",
        baseline: { width: 4, height: 3 },
        current: { width: 6, height: 2 },
        pixels: 18,
        changed_pixels: 8,
        changed_ratio: 0.444444,
        image: join(result.folder!, "a.png"),
      },
    ])
  })
})

describe("the threshold", () => {
  const SHADE = flatImage(2, 2, [100, 100, 100, 255])
  const THREE_OFF = flatImage(2, 2, [103, 100, 100, 255])

  /** The changed pixels of the one pair, whose current image is three off in red, in a call with `setting` and `threshold`. */
  async function changedWith(setting: number | undefined, threshold?: number): Promise<[number, number]> {
    const setup = await compareSetup(setting === undefined ? undefined : { compare_threshold: setting })
    await writeShot(setup.baseline, "a.png", SHADE)
    await writeShot(setup.current, "a.png", THREE_OFF)
    const result = await invoke(screenshotCompare, compareArgs({ threshold }), setup.ctx)
    return [result.threshold, result.pairs[0]!.changed_pixels]
  }

  test("is 0 without a setting or an argument: any difference counts", async () => {
    expect(await changedWith(undefined)).toEqual([0, 4])
  })

  test("a difference equal to the threshold is unchanged, and one more than it is changed", async () => {
    expect(await changedWith(undefined, 3)).toEqual([3, 0])
    expect(await changedWith(undefined, 2)).toEqual([2, 4])
  })

  test("the setting changes the default, and the argument overrides it", async () => {
    expect(await changedWith(3)).toEqual([3, 0])
    expect(await changedWith(3, 2)).toEqual([2, 4])
    expect(await changedWith(3, 0)).toEqual([0, 4])
  })

  test("the alpha channel counts like the others", async () => {
    const setup = await compareSetup()
    await writeShot(setup.baseline, "a.png", flatImage(1, 1, [9, 9, 9, 255]))
    await writeShot(setup.current, "a.png", flatImage(1, 1, [9, 9, 9, 250]))
    expect((await invoke(screenshotCompare, compareArgs({ threshold: 5 }), setup.ctx)).counts.changed).toBe(0)
    expect((await invoke(screenshotCompare, compareArgs({ threshold: 4 }), setup.ctx)).counts.changed).toBe(1)
  })
})

describe("a pair that cannot be compared", () => {
  /** Writes the five kinds of bad file into `dir`, and a good `ok.png`, which every other directory's file pairs with. */
  async function writeBad(dir: string, setup: CompareSetup): Promise<void> {
    const good = await pngBytesOf(flatImage(2, 2, WHITE))
    await writeFile(join(dir, "ok.png"), good)
    await writeFile(join(setup.cwd, "real.png"), good)
    await symlink(join(setup.cwd, "real.png"), join(dir, "link.png"))
    await mkdir(join(dir, "dir.png"))
    await writeFile(join(dir, "text.png"), "these bytes are no picture")
    await writeFile(join(dir, "cut.png"), good.subarray(0, good.length - 20))
    await writeFile(join(dir, "big.png"), "")
    await truncate(join(dir, "big.png"), MAX_IMAGE_BYTES + 1)
  }

  const REASONS: readonly (readonly [string, FailedPair["reason"]])[] = [
    ["big.png", "too_large"],
    ["cut.png", "damaged"],
    ["dir.png", "not_a_file"],
    ["link.png", "not_a_file"],
    ["text.png", "not_png"],
  ]

  test.each(["baseline", "current"] as const)(
    "a bad file on the %s side is a failed pair with that side, and the other pairs are compared",
    async (side) => {
      const setup = await compareSetup()
      await writeBad(setup[side], setup)
      const other = side === "baseline" ? setup.current : setup.baseline
      for (const [name] of REASONS) await writeBoth([other], name, 2, 2)
      await writeBoth([other], "ok.png", 2, 2)
      const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
      expect(result.failed).toEqual(REASONS.map(([name, reason]) => ({ name, reason, side })))
      expect(result.pairs.map(({ name, changed_pixels }) => [name, changed_pixels])).toEqual([["ok.png", 0]])
      expect(result.counts).toMatchObject({ changed: 0, unchanged: 1, failed: 5 })
      expect(result.folder).toBeNull()
    },
  )

  test("a pair whose rectangle is over the limit is too_large with no side", async () => {
    const setup = await compareSetup()
    await writeShot(setup.baseline, "tall.png", flatImage(1, 32_768, WHITE))
    await writeShot(setup.current, "tall.png", flatImage(1, 1, WHITE))
    await writeBoth([setup.baseline, setup.current], "ok.png")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.failed).toEqual([{ name: "tall.png", reason: "too_large" }])
    expect(result.failed[0]).not.toHaveProperty("side")
    expect(result.pairs.map(({ name }) => name)).toEqual(["ok.png"])
  })

  test("is in the manifest of a call that saved, and the pairs that changed are still saved", async () => {
    const setup = await compareSetup()
    await writeShot(setup.baseline, "a.png", flatImage(2, 2, WHITE))
    await writeShot(setup.current, "a.png", flatImage(2, 2, [0, 0, 0, 255]))
    await writeFile(join(setup.baseline, "bad.png"), "text")
    await writeBoth([setup.current], "bad.png", 2, 2)
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.counts).toMatchObject({ changed: 1, failed: 1 })
    const manifest = JSON.parse(await readFile(result.manifest!, "utf8"))
    expect(manifest.failed).toEqual([{ name: "bad.png", reason: "not_png", side: "baseline" }])
  })
})

describe("a name on one side only", () => {
  test("is listed and never opened, even a dangling link or a file that is no picture", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline, setup.current], "both.png")
    await writeFile(join(setup.baseline, "only-text.png"), "text")
    await symlink(join(setup.cwd, "nowhere"), join(setup.current, "gone.png"))
    await mkdir(join(setup.current, "only-dir.png"))
    const open = spyOn(fs, "open")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.only_baseline).toEqual(["only-text.png"])
    expect(result.only_current).toEqual(["gone.png", "only-dir.png"])
    expect(result.failed).toEqual([])
    expect(result.counts).toMatchObject({ unchanged: 1, only_baseline: 1, only_current: 2, failed: 0 })
    expect(open.mock.calls.map(([path]) => String(path).split("/").pop()).sort()).toEqual(["both.png", "both.png"])
  })

  test("pairs by exact name, case included", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline], "Home.png")
    await writeBoth([setup.current], "home.PNG")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.pairs).toEqual([])
    expect([result.only_baseline, result.only_current]).toEqual([["Home.png"], ["home.PNG"]])
  })
})
