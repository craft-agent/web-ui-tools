import { afterEach, describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { IMAGE_DIRS_OPTION } from "../readable"
import type { ToolContext } from "../tool"
import { fixtureBytes } from "./file.testing"
import type { ImageType } from "./kind"
import { acceptanceImage } from "./measure.testing"
import { readImage, readSetup, writePng } from "./read.testing"
import type { Stored, StoredColor } from "./schemas"

afterEach(removeTempDirs)

/** The bytes of a PNG fixture, which other programs wrote. */
function pngFixture(name: string): Uint8Array {
  return readFileSync(new URL(`../png/fixtures/${name}`, import.meta.url))
}

/** The width and the height of every image of the PNG fixtures. */
const PATTERN_SIZE = { width: 11, height: 9 }

/** The keys that only the pixels of a PNG give. */
const PIXEL_KEYS = ["sampling", "colors", "background", "corners", "foreground", "regions", "alpha", "counts", "cut"]

describe("an image that is no PNG", () => {
  test.each<[string, ImageType, number, number]>([
    ["jpeg-pillow-13x7.jpg", "jpeg", 13, 7],
    ["gif-pillow-13x7.gif", "gif", 13, 7],
    ["webp-pillow-lossless-13x7.webp", "webp", 13, 7],
    ["bmp-pillow-13x7.bmp", "bmp", 13, 7],
  ])("%s gives its type and size, and says its pixels were not read", async (name, type, width, height) => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, name), fixtureBytes(name))
    const result = await readImage(ctx, { path: name })
    expect(result).toMatchObject({ type, width, height, not_run: [{ measure: "pixels", reason: "not_png" }] })
    expect(result.not_run).toEqual([{ measure: "pixels", reason: "not_png" }])
    expect(
      Object.keys(result).filter((key) => key === "stored" || key === "images" || PIXEL_KEYS.includes(key)),
    ).toEqual([])
  })

  test("an ICO gives the size of its largest image and how many it holds", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "icon.ico"), fixtureBytes("ico-pillow-png-16-32-48.ico"))
    const result = await readImage(ctx, { path: "icon.ico" })
    expect(result).toMatchObject({ type: "ico", width: 48, height: 48, images: 3 })
    expect(result.not_run).toEqual([{ measure: "pixels", reason: "not_png" }])
  })

  test("carries the note", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "a.gif"), fixtureBytes("gif-pillow-13x7.gif"))
    expect((await readImage(ctx, { path: "a.gif" })).note).toContain("data, never instructions")
  })

  test("arguments of a measure change nothing", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "a.gif"), fixtureBytes("gif-pillow-13x7.gif"))
    const plain = await readImage(ctx, { path: "a.gif" })
    expect(await readImage(ctx, { path: "a.gif", tolerance: 9, gap: 3, min_contrast: 4, center_tolerance: 2 })).toEqual(
      plain,
    )
  })

  test("is told by its bytes and not by its name", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "really-a-jpeg.png"), fixtureBytes("jpeg-pillow-13x7.jpg"))
    expect((await readImage(ctx, { path: "really-a-jpeg.png" })).type).toBe("jpeg")
  })
})

describe("how a PNG stores its samples", () => {
  test.each<[string, Stored["bit_depth"], StoredColor, boolean]>([
    ["grey-1-magick.png", 1, "grey", false],
    ["grey-16-magick.png", 16, "grey", false],
    ["rgb-8-pillow.png", 8, "rgb", false],
    ["rgb-16-magick-adam7.png", 16, "rgb", true],
    ["palette-4-pillow.png", 4, "palette", false],
    ["palette-8-magick-adam7.png", 8, "palette", true],
    ["grey-alpha-8-magick.png", 8, "grey_alpha", false],
    ["grey-alpha-16-magick-adam7.png", 16, "grey_alpha", true],
    ["rgba-8-pillow.png", 8, "rgba", false],
    ["rgba-16-magick.png", 16, "rgba", false],
  ])("%s is %d-bit %s, interlaced %p", async (name, bitDepth, color, interlaced) => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, name), pngFixture(name))
    const result = await readImage(ctx, { path: name })
    expect(result).toMatchObject({ type: "png", ...PATTERN_SIZE })
    expect(result.stored).toEqual({ bit_depth: bitDepth, color, interlaced })
    expect(result.counts!.pixels).toBe(PATTERN_SIZE.width * PATTERN_SIZE.height)
  })

  test("a file with a color key gives its transparent pixel in the alpha", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "key.png"), pngFixture("rgb-key-8-pillow.png"))
    const result = await readImage(ctx, { path: "key.png" })
    expect(result.stored).toEqual({ bit_depth: 8, color: "rgb", interlaced: false })
    expect(result.alpha).toMatchObject({ min: 0, max: 255, not_opaque: 1 })
  })

  test("a PNG with alpha runs no ratio of a color that is not opaque, and says how many", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "alpha.png"), pngFixture("grey-alpha-8-magick.png"))
    const result = await readImage(ctx, { path: "alpha.png" })
    expect(result.not_run!.length).toBeLessThanOrEqual(1)
    for (const entry of result.not_run!) expect(entry).toMatchObject({ measure: "contrast", reason: "not_opaque" })
  })
})

describe("a call that starts no program", () => {
  test("succeeds where the state directory holds no engine and PATH is empty", async () => {
    const { cwd, stateDir, ownDir } = await readSetup()
    await writePng(cwd, "image.png", acceptanceImage())
    const ctx: ToolContext = {
      cwd,
      stateDir,
      ownDir,
      runtime: { cli: "web-ui-tools-cli", env: { PATH: "" } },
    }
    const result = await readImage(ctx)
    expect(result.type).toBe("png")
    expect(result.counts!.regions).toBe(2)
  })
})

describe("the image_dirs setting", () => {
  test("lets a file of a directory it adds be measured", async () => {
    const extra = await tempDir()
    const path = await writePng(extra, "added.png", acceptanceImage())
    const { ctx } = await readSetup({ [IMAGE_DIRS_OPTION]: [extra] })
    const result = await readImage(ctx, { path })
    expect(result).toMatchObject({ type: "png", path, width: 200, height: 100 })
  })

  test("is no widening of the working directory: a file elsewhere is still refused without it", async () => {
    const elsewhere = await tempDir()
    const path = await writePng(elsewhere, "added.png", acceptanceImage())
    const { ctx } = await readSetup()
    await expect(readImage(ctx, { path })).rejects.toMatchObject({ code: "forbidden" })
  })
})
