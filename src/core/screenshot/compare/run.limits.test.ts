import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test"
import * as fs from "node:fs/promises"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../../engine/engine.testing"
import { pathExists } from "../../page/load.testing"
import { invoke } from "../../tool"
import { screenshotCompare } from "../compare"
import { clock } from "../folder"
import { AT, STAMP, namesIn, restoreClock, setClock } from "../screenshot.testing"
import {
  RED,
  WHITE,
  compareArgs,
  compareSetup,
  restoreBudget,
  useBudgetTimes,
  writeBoth,
  writeShot,
  type CompareSetup,
} from "./call.testing"
import { flatImage } from "./compare.testing"

beforeEach(() => setClock(AT))
afterEach(async () => {
  mock.restore()
  restoreClock()
  restoreBudget()
  await removeTempDirs()
})

/** Writes `names` as pairs whose current image is red where the baseline's is white, so each changed. */
async function writeChanged(setup: CompareSetup, ...names: string[]): Promise<void> {
  for (const name of names) {
    await writeShot(setup.baseline, name, flatImage(3, 2, WHITE))
    await writeShot(setup.current, name, flatImage(3, 2, RED))
  }
}

/** The folder of the output directory that holds the folders of the calls. */
const comparisons = (setup: CompareSetup) => join(setup.outputDir, "comparisons")

describe("the call's time", () => {
  test("a pair the call has no time for, and every pair after it, is not_run as time_limit and counted", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    await writeBoth([setup.baseline, setup.current], "b.png")
    await writeBoth([setup.baseline, setup.current], "c.png")
    useBudgetTimes([0, 0, 300_000])
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.pairs.map(({ name }) => name)).toEqual(["a.png"])
    expect(result.not_run).toEqual([
      { name: "b.png", reason: "time_limit" },
      { name: "c.png", reason: "time_limit" },
    ])
    expect(result.counts).toMatchObject({ changed: 1, unchanged: 0, not_run: 2 })
    const manifest = JSON.parse(await readFile(result.manifest!, "utf8"))
    expect(manifest.not_run).toEqual(result.not_run)
  })

  test("a call that has time for every pair reaches them all", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline, setup.current], "a.png")
    await writeBoth([setup.baseline, setup.current], "b.png")
    useBudgetTimes([0, 299_999])
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.not_run).toEqual([])
    expect(result.counts.unchanged).toBe(2)
  })
})

describe("a call that is aborted", () => {
  /** The context with a signal the test aborts. */
  function abortable(setup: CompareSetup): { ctx: CompareSetup["ctx"]; abort: () => void } {
    const controller = new AbortController()
    return { ctx: { ...setup.ctx, signal: controller.signal }, abort: () => controller.abort() }
  }

  test("before the first pair stops with the abort error and makes nothing", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    const ctx = { ...setup.ctx, signal: AbortSignal.abort() }
    await expect(invoke(screenshotCompare, compareArgs(), ctx)).rejects.toMatchObject({ name: "AbortError" })
    expect(await pathExists(setup.outputDir)).toBe(false)
  })

  test("while the first image is made leaves no temporary file and no empty folder", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    const { ctx, abort } = abortable(setup)
    clock.now = () => {
      abort()
      return new Date(AT)
    }
    await expect(invoke(screenshotCompare, compareArgs(), ctx)).rejects.toMatchObject({ name: "AbortError" })
    expect(await namesIn(comparisons(setup))).toEqual([])
  })

  test("after an image was saved keeps the folder with that image alone, and no manifest", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png", "b.png")
    const { ctx, abort } = abortable(setup)
    const link = fs.link
    spyOn(fs, "link").mockImplementation(async (existing, target) => {
      await link(existing, target)
      if (String(target).endsWith("a.png")) abort()
    })
    await expect(invoke(screenshotCompare, compareArgs(), ctx)).rejects.toMatchObject({ name: "AbortError" })
    expect(await namesIn(join(comparisons(setup), STAMP))).toEqual(["a.png"])
  })
})

describe("an image that cannot be saved", () => {
  /** Makes the link that gives a file its name fail for the names that end as `suffix` does. */
  function failLinks(suffix: string): void {
    const link = fs.link
    spyOn(fs, "link").mockImplementation(async (existing, target) => {
      if (String(target).endsWith(suffix)) throw new Error(`no room at ${String(target)}`)
      return link(existing, target)
    })
  }

  test("keeps its counts with no image, is recorded once under errors.images, and leaves no temporary file", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png", "b.png")
    failLinks("b.png")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const folder = join(comparisons(setup), STAMP)
    expect(result.pairs.map(({ name, changed_pixels, image }) => [name, changed_pixels, image])).toEqual([
      ["a.png", 6, join(folder, "a.png")],
      ["b.png", 6, null],
    ])
    expect(result.counts).toMatchObject({ changed: 2, failed: 0 })
    expect(Object.keys(result.errors!)).toEqual(["images"])
    expect(result.errors!.images).toStartWith("internal_error: ")
    expect(result.errors!.images).not.toContain(setup.outputDir)
    expect(await namesIn(folder)).toEqual(["a.png", "comparison.json"])
    const manifest = JSON.parse(await readFile(result.manifest!, "utf8"))
    expect(manifest.pairs.map(({ image }: { image: string | null }) => image)).toEqual(["a.png", null])
  })

  test("when none can be saved, the folder this call made is removed and the result has none", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png", "b.png")
    failLinks(".png")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, counts: { changed: 2 } })
    expect(result.pairs.map(({ image }) => image)).toEqual([null, null])
    expect(result.errors?.images).toBeTruthy()
    expect(await namesIn(comparisons(setup))).toEqual([])
  })

  test("a write that fails half-way closes the file, tears the writer down and leaves nothing", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    const open = fs.open
    let closed = 0
    spyOn(fs, "open").mockImplementation(async (path, flags, mode) => {
      const handle = await open(path, flags, mode)
      if (!String(path).endsWith(".part")) return handle
      const close = handle.close.bind(handle)
      handle.writeFile = async () => {
        throw new Error("disk full")
      }
      handle.close = async () => {
        closed++
        return close()
      }
      return handle
    })
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(closed).toBe(1)
    expect(result.pairs[0]).toMatchObject({ changed_pixels: 6, image: null })
    expect(result.errors?.images).toStartWith("internal_error: ")
    expect(result).toMatchObject({ folder: null, manifest: null })
    expect(await namesIn(comparisons(setup))).toEqual([])
  })

  test("a folder that cannot be made is recorded the same way and the counts are kept", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    await fs.mkdir(setup.outputDir, { recursive: true })
    await writeFile(comparisons(setup), "a file")
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    expect(result.errors?.images).toStartWith("forbidden: The folder for this kind of file is not a plain directory")
    expect(result.pairs[0]).toMatchObject({ changed_pixels: 6, image: null })
    expect(result).toMatchObject({ folder: null, manifest: null })
    expect(await namesIn(setup.outputDir)).toEqual(["comparisons"])
  })
})

describe("a manifest that cannot be written", () => {
  test("is recorded under errors.manifest, the result has no manifest, and the images stay", async () => {
    const setup = await compareSetup()
    await writeChanged(setup, "a.png")
    const link = fs.link
    spyOn(fs, "link").mockImplementation(async (existing, target) => {
      if (String(target).endsWith("comparison.json")) await fs.mkdir(target)
      return link(existing, target)
    })
    const result = await invoke(screenshotCompare, compareArgs(), setup.ctx)
    const folder = join(comparisons(setup), STAMP)
    expect(result.folder).toBe(folder)
    expect(result.manifest).toBeNull()
    expect(result.errors?.manifest).toStartWith("internal_error: ")
    expect(result.errors?.manifest).not.toContain(setup.outputDir)
    expect(result.pairs[0]!.image).toBe(join(folder, "a.png"))
    expect(await namesIn(folder)).toEqual(["a.png", "comparison.json"])
  })
})
