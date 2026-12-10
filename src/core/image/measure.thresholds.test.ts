import { describe, expect, test } from "bun:test"
import { measurePixels } from "./measure"
import { fillBlock, flat, marked, pixelOf, type Pixel } from "./measure.testing"

/** A white image of 40 by 40 with a 2 by 2 mark of `mark` whose top left is at `x`, `y`. */
function whiteWithMark(mark: Pixel, x = 19, y = 19) {
  const image = flat(40, 40, pixelOf("#ffffff"))
  fillBlock(image, x, y, 2, 2, mark)
  return image
}

describe("min_contrast", () => {
  test("holds for a ratio above it, in the foreground and in a region", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#767676")), { minContrast: 4.5 })
    expect(measures.foreground.contrast).toBe(4.54222)
    expect(measures.foreground.contrast_holds).toBe(true)
    expect(measures.regions[0]!.contrast_holds).toBe(true)
  })

  test("does not hold for a ratio under it, in the foreground and in a region", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#777777")), { minContrast: 4.5 })
    expect(measures.foreground.contrast).toBe(4.47809)
    expect(measures.foreground.contrast_holds).toBe(false)
    expect(measures.regions[0]!.contrast_holds).toBe(false)
  })

  test("holds for a ratio equal to it", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#000000")), { minContrast: 21 })
    expect(measures.foreground.contrast_holds).toBe(true)
  })

  test("does not hold for a ratio that is 4.5 only after it is cut to six digits", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#9a6c5a")), { minContrast: 4.5 })
    expect(measures.foreground.contrast).toBe(4.5)
    expect(measures.foreground.contrast_holds).toBe(false)
  })

  test("is stated in the sampling, and absent from a part when not given", () => {
    const given = measurePixels(whiteWithMark(pixelOf("#777777")), { minContrast: 3 })
    expect(given.sampling).toEqual({ pixels: "all", tolerance: 0, gap: 16, min_contrast: 3 })
    const none = measurePixels(whiteWithMark(pixelOf("#777777")))
    expect("contrast_holds" in none.foreground).toBe(false)
    expect("contrast_holds" in none.regions[0]!).toBe(false)
  })
})

describe("center_tolerance", () => {
  test("holds when the offset on both axes equals it", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#000000"), 18, 18), { centerTolerance: 1 })
    expect(measures.foreground.offset).toEqual({ x: -1, y: -1 })
    expect(measures.foreground.centered).toBe(true)
    expect(measures.regions[0]!.centered).toBe(true)
  })

  test("does not hold when the offset on either axis is over it", () => {
    const horizontal = measurePixels(whiteWithMark(pixelOf("#000000"), 15, 19), { centerTolerance: 2 })
    expect(horizontal.foreground.offset).toEqual({ x: -4, y: 0 })
    expect(horizontal.foreground.centered).toBe(false)
    const vertical = measurePixels(whiteWithMark(pixelOf("#000000"), 19, 22), { centerTolerance: 2 })
    expect(vertical.foreground.offset).toEqual({ x: 0, y: 3 })
    expect(vertical.foreground.centered).toBe(false)
  })

  test("holds for a mark exactly in the middle when the tolerance is 0", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#000000")), { centerTolerance: 0 })
    expect(measures.foreground.centered).toBe(true)
  })

  test("is stated in the sampling, and absent from a part when not given", () => {
    const given = measurePixels(whiteWithMark(pixelOf("#000000")), { centerTolerance: 2.5 })
    expect(given.sampling).toEqual({ pixels: "all", tolerance: 0, gap: 16, center_tolerance: 2.5 })
    const none = measurePixels(whiteWithMark(pixelOf("#000000")))
    expect("centered" in none.foreground).toBe(false)
    expect("centered" in none.regions[0]!).toBe(false)
  })

  test("is compared with each listed region on its own", () => {
    const image = marked(
      100,
      40,
      [0, 0, 0],
      [
        [10, 20],
        [50, 19],
        [89, 20],
      ],
    )
    const measures = measurePixels(image, { centerTolerance: 0.5, gap: 4 })
    expect(measures.regions.map((region) => region.box!.x)).toEqual([50, 10, 89])
    expect(measures.regions.map((region) => region.centered)).toEqual([true, false, false])
    expect(measures.foreground.centered).toBe(true)
  })
})

describe("the options together", () => {
  test("give each part both answers and the sampling both thresholds", () => {
    const measures = measurePixels(whiteWithMark(pixelOf("#777777")), {
      minContrast: 4.5,
      centerTolerance: 0,
      tolerance: 2,
      gap: 8,
    })
    expect(measures.sampling).toEqual({
      pixels: "all",
      tolerance: 2,
      gap: 8,
      min_contrast: 4.5,
      center_tolerance: 0,
    })
    expect(measures.foreground.contrast_holds).toBe(false)
    expect(measures.foreground.centered).toBe(true)
  })
})
