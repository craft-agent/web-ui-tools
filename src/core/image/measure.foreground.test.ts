import { describe, expect, test } from "bun:test"
import { measurePixels } from "./measure"
import { FOREGROUND, foregroundMask } from "./measure/foreground"
import { fillBlock, flat, marked, randomImage, setPixel, type Pixel } from "./measure.testing"

/** The channels a pixel has, by name, with the pixel that is `delta` above the gray background in that one. */
const CHANNELS: readonly (readonly [name: string, index: number])[] = [
  ["red", 0],
  ["green", 1],
  ["blue", 2],
  ["alpha", 3],
]

/** The background of the images below. */
const GRAY: Pixel = [100, 100, 100, 200]

/** An image of `GRAY` with one pixel whose channel `index` is `delta` more than the background's. */
function differingBy(index: number, delta: number) {
  const image = flat(5, 5, GRAY)
  const pixel = [...GRAY] as number[]
  pixel[index] = pixel[index]! + delta
  setPixel(image, 2, 2, pixel as unknown as Pixel)
  return image
}

describe("the foreground", () => {
  test.each(CHANNELS)("leaves out a pixel whose %s differs by exactly the tolerance", (_, index) => {
    const measures = measurePixels(differingBy(index, 7), { tolerance: 7 })
    expect(measures.counts.foreground).toBe(0)
  })

  test.each(CHANNELS)("takes in a pixel whose %s differs by one more than the tolerance", (_, index) => {
    const measures = measurePixels(differingBy(index, 8), { tolerance: 7 })
    expect(measures.counts.foreground).toBe(1)
  })

  test.each(CHANNELS)("takes in a pixel whose %s is lower by one more than the tolerance", (_, index) => {
    const measures = measurePixels(differingBy(index, -8), { tolerance: 7 })
    expect(measures.counts.foreground).toBe(1)
  })

  test("takes in any difference when the tolerance is 0, which is the default", () => {
    expect(measurePixels(differingBy(2, 1)).counts.foreground).toBe(1)
  })

  test("leaves out a corner within the tolerance and marks it as background", () => {
    const image = marked(6, 6, GRAY, [[0, 0]], [103, 100, 100, 200])
    expect(measurePixels(image, { tolerance: 3 }).corners.top_left.background).toBe(true)
  })

  test("takes in a corner beyond the tolerance and marks it as no background", () => {
    const image = marked(6, 6, GRAY, [[0, 0]], [103, 100, 100, 200])
    const measures = measurePixels(image, { tolerance: 2 })
    expect(measures.corners.top_left).toEqual({ hex: "#676464", alpha: 200, background: false })
    expect(measures.corners.top_right.background).toBe(true)
  })

  test("takes its color from the most common color that is no background within the tolerance", () => {
    const image = flat(10, 10, [100, 100, 100])
    fillBlock(image, 0, 0, 10, 4, [101, 100, 100])
    fillBlock(image, 0, 9, 10, 1, [255, 0, 0])
    const near = measurePixels(image, { tolerance: 2 })
    expect(near.counts.foreground).toBe(10)
    expect(near.foreground.color).toEqual({ hex: "#ff0000", alpha: 255, pixels: 10 })
    const exact = measurePixels(image)
    expect(exact.counts.foreground).toBe(50)
    expect(exact.foreground.color).toEqual({ hex: "#656464", alpha: 255, pixels: 40 })
  })

  test("is the whole image but its background color when that color is most common", () => {
    const image = randomImage(30, 20, 2, 11)
    const measures = measurePixels(image)
    expect(measures.counts.foreground).toBe(600 - measures.background.pixels)
  })
})

describe("foregroundMask", () => {
  test("marks one byte for each pixel, top row first, and counts the marked", () => {
    const image = marked(
      3,
      2,
      [0, 0, 0],
      [
        [1, 0],
        [2, 1],
      ],
    )
    const { mask, pixels } = foregroundMask(image.rgba, { red: 0, green: 0, blue: 0, alpha: 255 }, 0)
    expect(Array.from(mask)).toEqual([0, FOREGROUND, 0, 0, 0, FOREGROUND])
    expect(pixels).toBe(2)
  })

  test("gives the same mask for pixels that do not begin on a 32-bit word", () => {
    const image = marked(
      4,
      3,
      [9, 9, 9],
      [
        [0, 0],
        [3, 2],
        [1, 1],
      ],
      [10, 9, 9],
    )
    const shifted = new Uint8Array(image.rgba.length + 1)
    shifted.set(image.rgba, 1)
    const background = { red: 9, green: 9, blue: 9, alpha: 255 }
    const aligned = foregroundMask(image.rgba, background, 0)
    const unaligned = foregroundMask(shifted.subarray(1), background, 0)
    expect(Array.from(unaligned.mask)).toEqual(Array.from(aligned.mask))
    expect(unaligned.pixels).toBe(3)
  })

  test("takes the tolerance in each channel for a pixel that is not on a word either", () => {
    const image = marked(2, 1, [9, 9, 9], [[1, 0]], [12, 9, 9])
    const shifted = new Uint8Array(image.rgba.length + 1)
    shifted.set(image.rgba, 1)
    const background = { red: 9, green: 9, blue: 9, alpha: 255 }
    expect(foregroundMask(shifted.subarray(1), background, 3).pixels).toBe(0)
    expect(foregroundMask(shifted.subarray(1), background, 2).pixels).toBe(1)
  })
})
