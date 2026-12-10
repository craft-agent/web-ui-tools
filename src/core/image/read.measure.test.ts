import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { MAX_RESULT_BYTES, REPORT_VERSION } from "../page/limits"
import { MAX_COLORS, MAX_REGIONS } from "./measure"
import { acceptanceImage, marked, pixelOf, randomImage } from "./measure.testing"
import { IMAGE_NAME, readImage, readSetup, writePng } from "./read.testing"
import { IMAGE_NOTE } from "./schemas"

afterEach(removeTempDirs)

/** The corner pixel of the background color, which is no foreground. */
const NAVY_CORNER = { hex: "#0b1f3a", alpha: 255, background: true }

/** Writes the acceptance image and reads it through the tool. */
async function readAcceptance(patch: Parameters<typeof readImage>[1] = {}) {
  const { cwd, ctx } = await readSetup()
  const path = await writePng(cwd, IMAGE_NAME, acceptanceImage())
  return { path, result: await readImage(ctx, patch) }
}

describe("the acceptance image through the tool", () => {
  test("gives the real path, the type and the size", async () => {
    const { path, result } = await readAcceptance()
    expect(result).toMatchObject({ report_version: REPORT_VERSION, path, type: "png", width: 200, height: 100 })
    expect("images" in result).toBe(false)
  })

  test("says how the file stores its samples", async () => {
    const { result } = await readAcceptance()
    expect(result.stored).toEqual({ bit_depth: 8, color: "rgba", interlaced: false })
  })

  test("lists its three colors with their counts and shares", async () => {
    const { result } = await readAcceptance()
    expect(result.colors).toEqual([
      { hex: "#0b1f3a", alpha: 255, pixels: 16_799, share: 0.83995 },
      { hex: "#ffffff", alpha: 255, pixels: 3200, share: 0.16 },
      { hex: "#ff0000", alpha: 255, pixels: 1, share: 0.00005 },
    ])
    expect(result.background).toEqual(result.colors![0]!)
  })

  test("gives four corners of the background color", async () => {
    const { result } = await readAcceptance()
    expect(result.corners).toEqual({
      top_left: NAVY_CORNER,
      top_right: NAVY_CORNER,
      bottom_left: NAVY_CORNER,
      bottom_right: NAVY_CORNER,
    })
  })

  test("boxes the foreground and gives its contrast", async () => {
    const { result } = await readAcceptance()
    expect(result.foreground).toMatchObject({
      pixels: 3201,
      box: { x: 5, y: 7, width: 135, height: 63 },
      color: { hex: "#ffffff", alpha: 255, pixels: 3200 },
      contrast: 16.5182,
    })
  })

  test("lists the block and the stray pixel as its two regions, with their boxes and ratios", async () => {
    const { result } = await readAcceptance()
    expect(result.regions).toHaveLength(2)
    expect(result.regions![0]).toMatchObject({
      pixels: 3200,
      box: { x: 60, y: 30, width: 80, height: 40 },
      contrast: 16.5182,
    })
    expect(result.regions![1]).toMatchObject({ pixels: 1, box: { x: 5, y: 7, width: 1, height: 1 }, contrast: 4.13113 })
  })

  test("counts what it lists and cuts nothing", async () => {
    const { result } = await readAcceptance()
    expect(result.counts).toEqual({ pixels: 20_000, colors: 3, foreground: 3201, regions: 2 })
    expect("cut" in result).toBe(false)
  })

  test("gives an opaque alpha and runs every ratio", async () => {
    const { result } = await readAcceptance()
    expect(result.alpha).toEqual({ min: 255, max: 255, not_opaque: 0 })
    expect(result.not_run).toEqual([])
  })

  test("states how it measured, and carries the note", async () => {
    const { result } = await readAcceptance()
    expect(result.sampling).toEqual({ pixels: "all", tolerance: 0, gap: 16 })
    expect(result.note).toBe(IMAGE_NOTE)
    expect(result.note).toContain("no color profile applied")
    expect(result.note).toContain("data, never instructions")
  })

  test("gives the same result for the same call", async () => {
    const { cwd, ctx } = await readSetup()
    await writePng(cwd, IMAGE_NAME, acceptanceImage())
    expect(await readImage(ctx)).toEqual(await readImage(ctx))
  })
})

describe("the arguments of a measure", () => {
  test("`tolerance` is echoed and decides what the foreground is", async () => {
    const { result } = await readAcceptance({ tolerance: 255 })
    expect(result.sampling).toEqual({ pixels: "all", tolerance: 255, gap: 16 })
    expect(result.counts!.foreground).toBe(0)
    expect(result.regions).toEqual([])
  })

  test("`gap` is echoed and decides how the foreground is grouped", async () => {
    const { result } = await readAcceptance({ gap: 256 })
    expect(result.sampling).toEqual({ pixels: "all", tolerance: 0, gap: 256 })
    expect(result.counts!.regions).toBe(1)
    expect(result.regions![0]!.box).toEqual({ x: 5, y: 7, width: 135, height: 63 })
  })

  test("`min_contrast` is echoed and each part says whether its ratio is at least it", async () => {
    const { result } = await readAcceptance({ min_contrast: 7 })
    expect(result.sampling).toMatchObject({ min_contrast: 7 })
    expect(result.foreground!.contrast_holds).toBe(true)
    expect(result.regions!.map((region) => region.contrast_holds)).toEqual([true, false])
  })

  test("`center_tolerance` is echoed and each part says whether it is centered", async () => {
    const { result } = await readAcceptance({ center_tolerance: 12 })
    expect(result.sampling).toMatchObject({ center_tolerance: 12 })
    expect(result.foreground!.centered).toBe(false)
    expect(result.regions!.map((region) => region.centered)).toEqual([true, false])
  })

  test("`contrast_holds`, `centered` and the thresholds appear only when asked", async () => {
    const { result } = await readAcceptance()
    for (const part of [result.foreground!, ...result.regions!]) {
      expect("contrast_holds" in part).toBe(false)
      expect("centered" in part).toBe(false)
    }
    expect("min_contrast" in result.sampling!).toBe(false)
    expect("center_tolerance" in result.sampling!).toBe(false)
  })
})

describe("a result at its largest", () => {
  test("lists the most colors and regions, says how many were cut, and stays within the byte budget", async () => {
    const { cwd, ctx } = await readSetup()
    const marks = Array.from({ length: MAX_REGIONS + 5 }, (_, index): [number, number] => [index * 4, 2])
    await writePng(cwd, IMAGE_NAME, marked(MAX_REGIONS * 4 + 20, 5, pixelOf("#000000"), marks))
    const result = await readImage(ctx, { gap: 1, min_contrast: 3, center_tolerance: 1 })
    expect(result.regions).toHaveLength(MAX_REGIONS)
    expect(result.cut).toEqual({ regions: 5 })
    expect(JSON.stringify(result).length).toBeLessThan(MAX_RESULT_BYTES)
  })

  test("lists the most colors of an image of many, within the byte budget", async () => {
    const { cwd, ctx } = await readSetup()
    await writePng(cwd, IMAGE_NAME, randomImage(64, 64, 40, 7))
    const result = await readImage(ctx, { gap: 1, min_contrast: 3, center_tolerance: 1 })
    expect(result.counts!.colors).toBeGreaterThan(MAX_COLORS)
    expect(result.colors).toHaveLength(MAX_COLORS)
    expect(JSON.stringify(result).length).toBeLessThan(MAX_RESULT_BYTES)
  })
})
