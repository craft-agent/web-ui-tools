import { afterEach, describe, expect, test } from "bun:test"
import { readFile, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { failure, removeTempDirs, tempDir } from "../../engine/engine.testing"
import { decodePng } from "../../png/decode"
import { FOREGROUND as FOREGROUND_BYTE } from "../measure/foreground"
import { FOREGROUND, ORIGINAL, coversHalf, writeForeground, writeOriginal } from "./images"

afterEach(removeTempDirs)

const FILE_MODE = 0o600
const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]

/** The RGB of the pixels of the PNG at `path`, flat. */
async function rgbOf(path: string): Promise<number[]> {
  const { header, rgba } = decodePng(await readFile(path))
  expect(header).toMatchObject({ bitDepth: 8, colorType: 2, interlaced: false })
  const rgb: number[] = []
  for (let offset = 0; offset < rgba.length; offset += 4) rgb.push(rgba[offset]!, rgba[offset + 1]!, rgba[offset + 2]!)
  return rgb
}

/** An image of `width` by `height` whose pixel `index` is `pixel(index)` as RGBA. */
function imageOf(width: number, height: number, pixel: (index: number) => number[]) {
  const rgba = new Uint8Array(width * height * 4)
  for (let index = 0; index < width * height; index++) rgba.set(pixel(index), index * 4)
  return { width, height, rgba }
}

describe("the names", () => {
  test("are the two images' and name their files", async () => {
    const dir = await tempDir()
    expect([ORIGINAL, FOREGROUND]).toEqual(["original", "foreground"])
    expect(
      await writeOriginal(
        dir,
        imageOf(1, 1, () => [1, 2, 3, 255]),
      ),
    ).toBe(join(dir, "original.png"))
    expect(await writeForeground(dir, { width: 1, height: 1 }, Uint8Array.of(1))).toBe(join(dir, "foreground.png"))
  })
})

describe("writeOriginal", () => {
  test("keeps an opaque pixel, makes a transparent one white and blends a half transparent one over white", async () => {
    const dir = await tempDir()
    const pixels = [
      [200, 100, 0, 255],
      [200, 100, 0, 0],
      [200, 100, 0, 128],
      [0, 0, 0, 1],
    ]
    const path = await writeOriginal(
      dir,
      imageOf(4, 1, (index) => pixels[index]!),
    )
    expect(await rgbOf(path)).toEqual([200, 100, 0, ...WHITE, 227, 177, 127, 254, 254, 254])
  })

  test("composites every value and every alpha as round((value * alpha + 255 * (255 - alpha)) / 255)", async () => {
    const dir = await tempDir()
    const image = imageOf(256, 256, (index) => [(index * 7) & 255, (index * 13) & 255, (index * 29) & 255, index >> 8])
    const rgb = await rgbOf(await writeOriginal(dir, image))
    const over = (value: number, alpha: number) => Math.floor((value * alpha + 255 * (255 - alpha) + 127) / 255)
    const expected = Array.from({ length: 256 * 256 }, (_, index) => {
      const alpha = index >> 8
      return [over((index * 7) & 255, alpha), over((index * 13) & 255, alpha), over((index * 29) & 255, alpha)]
    }).flat()
    expect(rgb).toEqual(expected)
  })

  test("is private to its owner", async () => {
    const path = await writeOriginal(
      await tempDir(),
      imageOf(2, 2, () => [9, 9, 9, 255]),
    )
    expect((await stat(path)).mode & 0o777).toBe(FILE_MODE)
  })

  test("writes a tall image in several bands and reads back whole", async () => {
    const image = imageOf(3, 5000, (index) => [index & 255, (index >> 4) & 255, (index * 3) & 255, 255])
    const rgb = await rgbOf(await writeOriginal(await tempDir(), image))
    const expected = Array.from({ length: 3 * 5000 }, (_, index) => [
      index & 255,
      (index >> 4) & 255,
      (index * 3) & 255,
    ]).flat()
    expect(rgb).toEqual(expected)
  })

  test("writes a wide image in several bands and reads back whole", async () => {
    const image = imageOf(20_000, 60, (index) => [index & 255, 7, (index >> 8) & 255, 255])
    const rgb = await rgbOf(await writeOriginal(await tempDir(), image))
    const expected = Array.from({ length: 20_000 * 60 }, (_, index) => [index & 255, 7, (index >> 8) & 255]).flat()
    expect(rgb).toEqual(expected)
  })

  test("does not replace a file that is there", async () => {
    const dir = await tempDir()
    await writeFile(join(dir, "original.png"), "mine")
    expect(
      await failure(
        writeOriginal(
          dir,
          imageOf(1, 1, () => [0, 0, 0, 255]),
        ),
      ),
    ).toBeInstanceOf(Error)
    expect(await readFile(join(dir, "original.png"), "utf8")).toBe("mine")
  })
})

describe("writeForeground", () => {
  test("is black where the mask holds foreground and white elsewhere", async () => {
    const dir = await tempDir()
    const mask = Uint8Array.of(FOREGROUND_BYTE, 0, 0, FOREGROUND_BYTE, FOREGROUND_BYTE, 0)
    const rgb = await rgbOf(await writeForeground(dir, { width: 3, height: 2 }, mask))
    expect(rgb).toEqual([...BLACK, ...WHITE, ...WHITE, ...BLACK, ...BLACK, ...WHITE])
  })

  test("is private to its owner", async () => {
    const path = await writeForeground(await tempDir(), { width: 2, height: 1 }, new Uint8Array(2))
    expect((await stat(path)).mode & 0o777).toBe(FILE_MODE)
  })

  test("writes a tall image in several bands and reads back whole", async () => {
    const height = 5000
    const mask = Uint8Array.from({ length: 3 * height }, (_, index) =>
      index % 7 === 0 || index > 14_990 ? FOREGROUND_BYTE : 0,
    )
    const rgb = await rgbOf(await writeForeground(await tempDir(), { width: 3, height }, mask))
    expect(rgb).toEqual(Array.from(mask, (value) => (value === FOREGROUND_BYTE ? BLACK : WHITE)).flat())
  })

  test("writes a wide image in several bands and reads back whole", async () => {
    const mask = Uint8Array.from({ length: 20_000 * 60 }, (_, index) => ((index >> 3) % 5 === 0 ? FOREGROUND_BYTE : 0))
    const rgb = await rgbOf(await writeForeground(await tempDir(), { width: 20_000, height: 60 }, mask))
    expect(rgb).toEqual(Array.from(mask, (value) => (value === FOREGROUND_BYTE ? BLACK : WHITE)).flat())
  })

  test("an image of one color is all black or all white", async () => {
    const dir = await tempDir()
    expect(
      await rgbOf(await writeForeground(dir, { width: 2, height: 2 }, new Uint8Array(4).fill(FOREGROUND_BYTE))),
    ).toEqual(Array.from({ length: 4 }, () => BLACK).flat())
  })
})

describe("coversHalf", () => {
  test.each([
    [0, 100, true],
    [50, 100, true],
    [51, 100, false],
    [100, 100, false],
    [1, 3, true],
    [2, 3, false],
    [1, 1, false],
    [0, 1, true],
  ])("a foreground of %i pixels in %i is %p", (foreground, pixels, covers) => {
    expect(coversHalf(foreground, pixels)).toBe(covers)
  })
})
