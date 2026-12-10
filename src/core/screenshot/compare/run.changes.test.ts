import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../../engine/engine.testing"
import { pathExists } from "../../page/load.testing"
import { decodePng } from "../../png/decode"
import { invoke } from "../../tool"
import { screenshotCompare } from "../compare"
import { AT, STAMP, jsonOf, namesIn, restoreClock, setClock } from "../screenshot.testing"
import {
  RED,
  WHITE,
  compareArgs,
  compareSetup,
  snapshotOf,
  writeBoth,
  writeShot,
  type CompareSetup,
} from "./call.testing"
import { CHANGED, colorAt, imageOf, panelLeft, PANEL_TOP } from "./compare.testing"
import { rectangleOf } from "./pixels"
import { COMPARE_NOTE } from "./schemas"
import { sheetSize } from "./sheet"

beforeEach(() => setClock(AT))
afterEach(async () => {
  restoreClock()
  await removeTempDirs()
})

/** A 4 by 3 image that is white, but red in the first `count` pixels of its first row. */
const withBlock = (count: number) => imageOf(4, 3, (x, y) => (y === 0 && x < count ? RED : WHITE))

/** The size of the images of these tests. */
const SIZE = { width: 4, height: 3 }

/** Writes the three pairs of the tests: `a` with 2 changed pixels, `b` with none and `c` with 1. */
async function writePairs(setup: CompareSetup): Promise<void> {
  for (const name of ["a.png", "b.png", "c.png"]) await writeShot(setup.baseline, name, withBlock(0))
  await writeShot(setup.current, "a.png", withBlock(2))
  await writeShot(setup.current, "b.png", withBlock(0))
  await writeShot(setup.current, "c.png", withBlock(1))
}

/** The permission bits of a path. */
const modeOf = async (path: string) => (await stat(path)).mode & 0o777

describe("a comparison in which nothing changed", () => {
  test("gives every pair as unchanged, makes no folder and no manifest, and not even the output directory", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline, setup.current], "a.png")
    await writeBoth([setup.baseline, setup.current], "b.png")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result).toEqual({
      report_version: 1,
      threshold: 0,
      baseline_dir: setup.baseline,
      current_dir: setup.current,
      folder: null,
      manifest: null,
      pairs: ["a.png", "b.png"].map((name) => ({
        name,
        baseline: SIZE,
        current: SIZE,
        pixels: 12,
        changed_pixels: 0,
        changed_ratio: 0,
        image: null,
      })),
      only_baseline: [],
      only_current: [],
      failed: [],
      not_run: [],
      counts: { changed: 0, unchanged: 2, only_baseline: 0, only_current: 0, failed: 0, not_run: 0 },
      note: COMPARE_NOTE,
    })
    expect(await pathExists(setup.outputDir)).toBe(false)
  })

  test("is the same for two empty directories", async () => {
    const setup = await compareSetup()
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.pairs).toEqual([])
    expect(result.counts).toEqual({
      changed: 0,
      unchanged: 0,
      only_baseline: 0,
      only_current: 0,
      failed: 0,
      not_run: 0,
    })
    expect(await pathExists(setup.outputDir)).toBe(false)
  })
})

describe("a comparison with changes", () => {
  test("gives the counts and the share, changed pairs first by share, and an image named as each changed pair", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const folder = join(setup.outputDir, "comparisons", STAMP)
    expect(result.folder).toBe(folder)
    expect(result.manifest).toBe(join(folder, "comparison.json"))
    expect(
      result.pairs.map(({ name, changed_pixels, changed_ratio, image }) => [
        name,
        changed_pixels,
        changed_ratio,
        image,
      ]),
    ).toEqual([
      ["a.png", 2, 0.166667, join(folder, "a.png")],
      ["c.png", 1, 0.0833333, join(folder, "c.png")],
      ["b.png", 0, 0, null],
    ])
    expect(result.counts).toEqual({
      changed: 2,
      unchanged: 1,
      only_baseline: 0,
      only_current: 0,
      failed: 0,
      not_run: 0,
    })
    expect(result.cut).toBeUndefined()
    expect(result.errors).toBeUndefined()
    expect(await namesIn(folder)).toEqual(["a.png", "c.png", "comparison.json"])
  })

  test("saves an image of the size of three panels, with the changed pixels in the difference panel", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const sheet = decodePng(await readFile(join(result.folder!, "a.png")))
    const size = sheetSize(rectangleOf(withBlock(0).header, withBlock(2).header))
    expect({ width: sheet.header.width, height: sheet.header.height }).toEqual(size)
    expect(colorAt(sheet, panelLeft(4, 2), PANEL_TOP)).toEqual(CHANGED)
    expect(colorAt(sheet, panelLeft(4, 2) + 2, PANEL_TOP)).not.toEqual(CHANGED)
  })

  test("writes comparison.json last as two-space JSON with every pair, whole, and the names of the image files", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    await writeBoth([setup.baseline], "only-b.png")
    await writeBoth([setup.current], "only-c.png")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const text = await readFile(result.manifest!, "utf8")
    expect(text.endsWith("}\n")).toBe(true)
    expect(text.startsWith('{\n  "manifest_version": 1,\n  "created"')).toBe(true)
    expect(JSON.parse(text)).toEqual({
      manifest_version: 1,
      created: "2026-01-02T03:04:05Z",
      baseline_dir: setup.baseline,
      current_dir: setup.current,
      threshold: 0,
      counts: { changed: 2, unchanged: 1, only_baseline: 1, only_current: 1, failed: 0, not_run: 0 },
      pairs: [
        {
          name: "a.png",
          baseline: SIZE,
          current: SIZE,
          pixels: 12,
          changed_pixels: 2,
          changed_ratio: 0.166667,
          image: "a.png",
        },
        {
          name: "c.png",
          baseline: SIZE,
          current: SIZE,
          pixels: 12,
          changed_pixels: 1,
          changed_ratio: 0.0833333,
          image: "c.png",
        },
        { name: "b.png", baseline: SIZE, current: SIZE, pixels: 12, changed_pixels: 0, changed_ratio: 0, image: null },
      ],
      only_baseline: ["only-b.png"],
      only_current: ["only-c.png"],
      failed: [],
      not_run: [],
    })
    expect(await jsonOf(result.manifest!)).toEqual(JSON.parse(text))
  })

  test("makes the folders mode 700 and the files mode 600", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    for (const dir of [setup.outputDir, join(setup.outputDir, "comparisons"), result.folder!]) {
      expect(await modeOf(dir)).toBe(0o700)
    }
    for (const name of await namesIn(result.folder!)) expect(await modeOf(join(result.folder!, name))).toBe(0o600)
  })

  test("a second call makes another folder and leaves the first one's files as they were", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const first = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const before = await snapshotOf(first.folder!)
    const second = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(second.folder).toBe(join(setup.outputDir, "comparisons", `${STAMP}-2`))
    expect(await snapshotOf(first.folder!)).toBe(before)
    expect(await namesIn(join(setup.outputDir, "comparisons"))).toEqual([STAMP, `${STAMP}-2`])
  })

  test("writes nothing into the baseline directory or the current one", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const before = [await snapshotOf(setup.baseline), await snapshotOf(setup.current)]
    await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect([await snapshotOf(setup.baseline), await snapshotOf(setup.current)]).toEqual(before)
  })

  test("reads a directory named by its absolute path, and one inside an earlier call's folder", async () => {
    const setup = await compareSetup()
    await writePairs(setup)
    const first = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const args = compareArgs({ baseline_dir: setup.baseline, current_dir: first.folder! })
    const second = await invoke(screenshotCompare, args, setup.ctx)
    expect(second.pairs.map(({ name }) => name)).toEqual(["a.png", "c.png"])
    expect(second.counts.failed).toBe(0)
  })
})
