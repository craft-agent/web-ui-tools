import { describe, expect, test } from "bun:test"
import type { PngImage } from "../../png/decode"
import type { PngHeader } from "../../png/header"
import { MAX_IMAGE_PIXELS } from "../../png/limit"
import { flatImage, imageOf, noisyImage, type Pixel } from "./compare.testing"
import { MAX_SIDE, countChanged, markRow, rectangleOf, shareOf, withinLimits } from "./pixels"

/** The header of an 8-bit RGBA image of `width` by `height`. */
function headerOf(width: number, height: number): PngHeader {
  return { width, height, bitDepth: 8, colorType: 6, interlaced: false }
}

/** How many pixels `markRow` marks over every row of the rectangle, and whether each row's own count agrees. */
function markedTotal(baseline: PngImage, current: PngImage, threshold: number): number {
  const { width, height } = rectangleOf(baseline.header, current.header)
  const mask = new Uint8Array(width)
  let total = 0
  for (let y = 0; y < height; y++) {
    const count = markRow(baseline, current, y, threshold, mask)
    expect(count).toBe(mask.reduce((sum, bit) => sum + bit, 0))
    total += count
  }
  return total
}

/** The pixel most of these tests fill an image with. */
const GREY: Pixel = [100, 100, 100, 100]

describe("a pair of one size", () => {
  test("identical images have no changed pixel", () => {
    const image = noisyImage(7, 5, 0)
    expect(countChanged(image, noisyImage(7, 5, 0), 0)).toBe(0)
  })

  test("a difference of 1 in one channel is changed at threshold 0 and not at 1", () => {
    for (let channel = 0; channel < 4; channel++) {
      const moved: [number, number, number, number] = [...GREY]
      moved[channel] += 1
      const current = imageOf(2, 2, (x, y) => (x === 1 && y === 1 ? moved : GREY))
      expect(countChanged(flatImage(2, 2, GREY), current, 0)).toBe(1)
      expect(countChanged(flatImage(2, 2, GREY), current, 1)).toBe(0)
    }
  })

  test.each([0, 1, 7, 128, 254])("a difference of exactly %d is not changed and one more is", (threshold) => {
    for (let channel = 0; channel < 4; channel++) {
      for (const sign of [1, -1]) {
        const start = sign === 1 ? 0 : 255
        const baseline = flatImage(1, 1, [start, start, start, start])
        const exact: [number, number, number, number] = [start, start, start, start]
        exact[channel] += sign * threshold
        const over: [number, number, number, number] = [start, start, start, start]
        over[channel] += sign * (threshold + 1)
        expect(countChanged(baseline, flatImage(1, 1, exact), threshold)).toBe(0)
        expect(countChanged(baseline, flatImage(1, 1, over), threshold)).toBe(1)
      }
    }
  })

  test("threshold 255 counts nothing", () => {
    expect(countChanged(flatImage(2, 2, [0, 0, 0, 0]), flatImage(2, 2, [255, 255, 255, 255]), 255)).toBe(0)
  })

  test("a pixel that differs in several channels counts once", () => {
    expect(countChanged(flatImage(3, 3, [0, 0, 0, 0]), flatImage(3, 3, [9, 9, 9, 9]), 0)).toBe(9)
  })

  test("reads an image whose bytes do not start on a word", () => {
    const base = noisyImage(5, 4, 0)
    const shifted = new Uint8Array(base.rgba.length + 1)
    shifted.set(base.rgba, 1)
    const unaligned: PngImage = { header: base.header, rgba: shifted.subarray(1) }
    const other = noisyImage(5, 4, 1)
    expect(countChanged(unaligned, other, 0)).toBe(countChanged(base, other, 0))
    expect(countChanged(unaligned, other, 2)).toBe(countChanged(base, other, 2))
  })
})

describe("a pair of two sizes", () => {
  test.each([
    ["wider", [5, 3, 3, 3], 6],
    ["narrower", [3, 3, 5, 3], 6],
    ["taller", [3, 5, 3, 3], 6],
    ["shorter", [3, 3, 3, 5], 6],
  ] as const)("a current image that is %s counts the area only one has", (_name, [bw, bh, cw, ch], extra) => {
    const baseline = flatImage(bw, bh, GREY)
    const current = flatImage(cw, ch, GREY)
    expect(countChanged(baseline, current, 0)).toBe(extra)
    expect(countChanged(current, baseline, 0)).toBe(extra)
  })

  test("both wider and shorter counts the two areas and not the corner neither has", () => {
    const baseline = flatImage(5, 2, GREY)
    const current = flatImage(2, 5, GREY)
    // The rectangle is 5 by 5: the baseline alone has 3 x 2 pixels, the current alone 2 x 3, and 3 x 3 are neither's.
    expect(rectangleOf(baseline.header, current.header).pixels).toBe(25)
    expect(countChanged(baseline, current, 0)).toBe(6 + 6)
    expect(countChanged(current, baseline, 0)).toBe(12)
  })

  test("a white extension counts, even where the colors would match nothing", () => {
    const baseline = flatImage(2, 2, [255, 255, 255, 255])
    const current = flatImage(2, 4, [255, 255, 255, 255])
    expect(countChanged(baseline, current, 0)).toBe(4)
    expect(countChanged(baseline, current, 255)).toBe(4)
  })
})

describe("the rectangle", () => {
  test("covers both images", () => {
    expect(rectangleOf(headerOf(3, 8), headerOf(5, 2))).toEqual({ width: 5, height: 8, pixels: 40 })
  })

  test("is within the limits at 48,000,000 pixels and not at one more", () => {
    expect(MAX_IMAGE_PIXELS).toBe(48_000_000)
    expect(withinLimits({ width: 6000, height: 8000, pixels: 48_000_000 })).toBe(true)
    expect(withinLimits({ width: 48_000_001, height: 1, pixels: 48_000_001 })).toBe(false)
    expect(withinLimits({ width: 6000, height: 8001, pixels: 48_006_000 })).toBe(false)
  })

  test("is within the limits at 32,767 on a side and not at 32,768", () => {
    expect(MAX_SIDE).toBe(32_767)
    expect(withinLimits({ width: 32_767, height: 1, pixels: 32_767 })).toBe(true)
    expect(withinLimits({ width: 1, height: 32_767, pixels: 32_767 })).toBe(true)
    expect(withinLimits({ width: 32_768, height: 1, pixels: 32_768 })).toBe(false)
    expect(withinLimits({ width: 1, height: 32_768, pixels: 32_768 })).toBe(false)
  })
})

describe("countChanged and markRow", () => {
  test.each([
    [9, 7, 9, 7],
    [9, 7, 12, 7],
    [12, 7, 9, 7],
    [9, 7, 9, 11],
    [9, 11, 9, 7],
    [9, 11, 12, 7],
    [12, 7, 9, 11],
    [1, 1, 6, 6],
    [6, 6, 1, 1],
  ])("agree for %dx%d against %dx%d at every threshold", (bw, bh, cw, ch) => {
    const baseline = noisyImage(bw, bh, 0)
    const current = noisyImage(cw, ch, 3)
    for (const threshold of [0, 1, 2, 3, 4, 5, 255]) {
      expect(countChanged(baseline, current, threshold)).toBe(markedTotal(baseline, current, threshold))
    }
  })

  test("count pixels that moved by different amounts differently by threshold", () => {
    const baseline = noisyImage(40, 30, 0)
    const current = noisyImage(40, 30, 2)
    const counts = [0, 1, 2, 3, 4].map((threshold) => countChanged(baseline, current, threshold))
    expect(counts[0]).toBeGreaterThan(0)
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThan(counts[i - 1]!)
  })

  test("markRow marks the pixels of one row and zeroes what neither image has", () => {
    const baseline = flatImage(4, 1, GREY)
    const current = imageOf(2, 3, (x) => (x === 1 ? [0, 0, 0, 255] : GREY))
    const mask = new Uint8Array(4).fill(7)
    expect(markRow(baseline, current, 0, 0, mask)).toBe(3)
    expect(Array.from(mask)).toEqual([0, 1, 1, 1])
    mask.fill(7)
    expect(markRow(baseline, current, 1, 0, mask)).toBe(2)
    expect(Array.from(mask)).toEqual([1, 1, 0, 0])
  })
})

describe("shareOf", () => {
  test("is 0 when nothing changed and 1 when all did", () => {
    expect(shareOf(0, 100)).toBe(0)
    expect(shareOf(100, 100)).toBe(1)
  })

  test("keeps one pixel of 23,592,960 from reading as 0", () => {
    expect(shareOf(1, 23_592_960)).toBe(4.23855e-8)
  })

  test("keeps six significant digits", () => {
    expect(shareOf(1, 3)).toBe(0.333333)
    expect(shareOf(2, 3)).toBe(0.666667)
  })
})
