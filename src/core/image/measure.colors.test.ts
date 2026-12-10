import { describe, expect, test } from "bun:test"
import { MAX_COLORS, measurePixels, type MeasuredImage } from "./measure"
import { distinctImage, flat, randomImage, setPixel, type Pixel } from "./measure.testing"

/** The image of one row whose pixels are `pixels`. */
function rowOf(pixels: readonly Pixel[]): MeasuredImage {
  const image = flat(pixels.length, 1, [0, 0, 0])
  pixels.forEach((pixel, x) => setPixel(image, x, 0, pixel))
  return image
}

/** `pixel` repeated `count` times. */
function times(count: number, pixel: Pixel): Pixel[] {
  return Array.from({ length: count }, () => pixel)
}

/** The colors of `image` as "#rrggbb/alpha" with their counts, by a map: the most common first, equal counts by red, green, blue, alpha. */
function mapCount(image: MeasuredImage): { readonly distinct: number; readonly top: [string, number][] } {
  const counts = new Map<number, number>()
  for (let offset = 0; offset < image.rgba.length; offset += 4) {
    const key = new DataView(image.rgba.buffer).getUint32(offset)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])
  const top = sorted.slice(0, MAX_COLORS).map(([key, pixels]): [string, number] => {
    const hex = `#${(key >>> 8).toString(16).padStart(6, "0")}/${key & 255}`
    return [hex, pixels]
  })
  return { distinct: counts.size, top }
}

/** The colors a measure lists as "#rrggbb/alpha" with their counts. */
function listed(image: MeasuredImage): [string, number][] {
  return measurePixels(image).colors.map((color): [string, number] => [`${color.hex}/${color.alpha}`, color.pixels])
}

describe("the colors of an image", () => {
  test("are ordered by red, green, blue and alpha when their counts are equal", () => {
    const image = rowOf([
      ...times(2, [1, 0, 0, 255]),
      ...times(2, [0, 2, 0, 255]),
      ...times(2, [0, 1, 5, 255]),
      ...times(2, [0, 1, 5, 100]),
    ])
    expect(listed(image)).toEqual([
      ["#000105/100", 2],
      ["#000105/255", 2],
      ["#000200/255", 2],
      ["#010000/255", 2],
    ])
  })

  test("come before others of fewer pixels whatever their values", () => {
    const image = rowOf([...times(3, [200, 0, 0]), ...times(4, [0, 0, 7]), [0, 0, 1]])
    expect(listed(image).map(([, pixels]) => pixels)).toEqual([4, 3, 1])
  })

  test("are two when they differ only in alpha", () => {
    const image = rowOf([...times(3, [9, 9, 9, 255]), ...times(2, [9, 9, 9, 254])])
    const measures = measurePixels(image)
    expect(measures.counts.colors).toBe(2)
    expect(listed(image)).toEqual([
      ["#090909/255", 3],
      ["#090909/254", 2],
    ])
  })

  test("are 8 at most, and all of them are counted", () => {
    const pixels = Array.from({ length: 12 }, (_, index) => times(index + 1, [index, 0, 0] as Pixel)).flat()
    const measures = measurePixels(rowOf(pixels))
    expect(measures.colors).toHaveLength(8)
    expect(measures.counts.colors).toBe(12)
    expect(measures.colors.map((color) => color.pixels)).toEqual([12, 11, 10, 9, 8, 7, 6, 5])
  })

  test("have shares of the whole image", () => {
    const measures = measurePixels(rowOf([...times(3, [0, 0, 0]), [255, 255, 255]]))
    expect(measures.colors.map((color) => color.share)).toEqual([0.75, 0.25])
  })
})

describe("the exact count", () => {
  const cases: readonly (readonly [string, MeasuredImage])[] = [
    ["a 1 by 1 image", randomImage(1, 1, 1, 1)],
    ["3 colors over 37 by 29 pixels", randomImage(37, 29, 3, 2)],
    ["8 colors over 64 by 64 pixels", randomImage(64, 64, 8, 3)],
    ["9 colors over 50 by 41 pixels", randomImage(50, 41, 9, 4)],
    ["300 colors over 120 by 90 pixels", randomImage(120, 90, 300, 5)],
    ["5000 colors over 200 by 150 pixels", randomImage(200, 150, 5000, 6)],
    ["pixels that are all distinct", distinctImage(97, 83)],
  ]

  test.each(cases)("agrees with a map on %s", (_, image) => {
    const expected = mapCount(image)
    const measures = measurePixels(image)
    expect(measures.counts.colors).toBe(expected.distinct)
    expect(listed(image)).toEqual(expected.top)
  })
})
