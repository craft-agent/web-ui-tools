import { describe, expect, test } from "bun:test"
import { measurePixels } from "./measure"
import { alphaRangeOf } from "./measure/alpha"
import { flat, marked, setPixel } from "./measure.testing"

describe("an image with no foreground", () => {
  const measures = measurePixels(flat(7, 5, [10, 20, 30, 128]), { minContrast: 3, centerTolerance: 1 })

  test("has a foreground of 0 pixels with no box, color or ratio", () => {
    expect(measures.foreground).toEqual({
      pixels: 0,
      share: 0,
      box: null,
      margins: null,
      offset: null,
      color: null,
      contrast: null,
    })
  })

  test("has no regions, and none left out", () => {
    expect(measures.regions).toEqual([])
    expect(measures.counts).toEqual({ pixels: 35, colors: 1, foreground: 0, regions: 0 })
    expect("cut" in measures).toBe(false)
  })

  test("still gives its colors, background, corners and alpha, and runs no ratio", () => {
    expect(measures.colors).toEqual([{ hex: "#0a141e", alpha: 128, pixels: 35, share: 1 }])
    expect(measures.corners.bottom_right).toEqual({ hex: "#0a141e", alpha: 128, background: true })
    expect(measures.alpha).toEqual({ min: 128, max: 128, not_opaque: 35 })
    expect(measures.not_run).toEqual([])
  })
})

describe("an image of one pixel", () => {
  test("is its own background in all four corners", () => {
    const measures = measurePixels(flat(1, 1, [1, 2, 3]))
    expect(measures.counts).toEqual({ pixels: 1, colors: 1, foreground: 0, regions: 0 })
    expect(measures.corners.top_left).toEqual({ hex: "#010203", alpha: 255, background: true })
    expect(measures.corners.bottom_right).toEqual(measures.corners.top_left)
  })
})

describe("an image of one row or one column", () => {
  test("of one pixel in height gives a box of one row", () => {
    const measures = measurePixels(
      marked(
        9,
        1,
        [0, 0, 0],
        [
          [2, 0],
          [3, 0],
          [7, 0],
        ],
      ),
      { gap: 2 },
    )
    expect(measures.counts).toEqual({ pixels: 9, colors: 2, foreground: 3, regions: 2 })
    expect(measures.foreground.box).toEqual({ x: 2, y: 0, width: 6, height: 1 })
    expect(measures.foreground.margins).toEqual({ left: 2, top: 0, right: 1, bottom: 0 })
    expect(measures.foreground.offset).toEqual({ x: 0.5, y: 0 })
    expect(measures.regions.map((region) => region.box)).toEqual([
      { x: 2, y: 0, width: 2, height: 1 },
      { x: 7, y: 0, width: 1, height: 1 },
    ])
  })

  test("of one pixel in width gives a box of one column", () => {
    const measures = measurePixels(
      marked(
        1,
        9,
        [0, 0, 0],
        [
          [0, 1],
          [0, 8],
        ],
      ),
      { gap: 3 },
    )
    expect(measures.counts.regions).toBe(2)
    expect(measures.foreground.box).toEqual({ x: 0, y: 1, width: 1, height: 8 })
    expect(measures.foreground.margins).toEqual({ left: 0, top: 1, right: 0, bottom: 0 })
    expect(measures.corners.top_left.background).toBe(true)
    expect(measures.corners.bottom_left.background).toBe(false)
  })
})

describe("an image narrower than the gap", () => {
  test("is one column of cells, so foreground in two cells that touch is one region", () => {
    const measures = measurePixels(
      marked(
        5,
        20,
        [0, 0, 0],
        [
          [0, 0],
          [4, 19],
        ],
      ),
    )
    expect(measures.counts.regions).toBe(1)
    expect(measures.regions[0]!.box).toEqual({ x: 0, y: 0, width: 5, height: 20 })
  })

  test("is cut into cells by its height, so pixels far apart there are two regions", () => {
    const measures = measurePixels(
      marked(
        5,
        80,
        [0, 0, 0],
        [
          [2, 2],
          [2, 77],
        ],
      ),
    )
    expect(measures.counts.regions).toBe(2)
  })
})

describe("the alpha of an image", () => {
  test("gives its lowest and highest values and how many pixels are not opaque", () => {
    const image = flat(10, 10, [5, 5, 5, 255])
    setPixel(image, 0, 0, [5, 5, 5, 0])
    setPixel(image, 3, 4, [5, 5, 5, 17])
    setPixel(image, 9, 9, [5, 5, 5, 254])
    expect(measurePixels(image).alpha).toEqual({ min: 0, max: 255, not_opaque: 3 })
  })

  test("is 0 and 0 for an image that is fully transparent", () => {
    expect(alphaRangeOf(flat(3, 3, [9, 9, 9, 0]).rgba)).toEqual({ min: 0, max: 0, not_opaque: 9 })
  })

  test("counts an image of alpha 254 as not opaque", () => {
    expect(alphaRangeOf(flat(2, 2, [9, 9, 9, 254]).rgba)).toEqual({ min: 254, max: 254, not_opaque: 4 })
  })
})

describe("a foreground that fills the image", () => {
  test("has margins of 0 and an offset of 0", () => {
    const measures = measurePixels(
      marked(
        6,
        6,
        [0, 0, 0],
        [
          [0, 0],
          [5, 5],
        ],
      ),
    )
    expect(measures.foreground.box).toEqual({ x: 0, y: 0, width: 6, height: 6 })
    expect(measures.foreground.margins).toEqual({ left: 0, top: 0, right: 0, bottom: 0 })
    expect(measures.foreground.offset).toEqual({ x: 0, y: 0 })
    expect(measures.corners.top_left.background).toBe(false)
  })
})

describe("a box off center by one pixel", () => {
  test("has a half pixel of offset toward the side that has the smaller margin", () => {
    const left = measurePixels(marked(10, 10, [0, 0, 0], [[4, 4]])).foreground
    expect(left.margins).toEqual({ left: 4, top: 4, right: 5, bottom: 5 })
    expect(left.offset).toEqual({ x: -0.5, y: -0.5 })
    const right = measurePixels(marked(10, 10, [0, 0, 0], [[5, 5]])).foreground
    expect(right.offset).toEqual({ x: 0.5, y: 0.5 })
  })

  test("has an offset of 0 when the box is in the middle", () => {
    const measures = measurePixels(marked(11, 11, [0, 0, 0], [[5, 5]]))
    expect(measures.foreground.offset).toEqual({ x: 0, y: 0 })
  })
})
