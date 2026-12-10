import { describe, expect, test } from "bun:test"
import { MAX_REGIONS, measurePixels } from "./measure"
import { fillBlock, flat, marked, seededRandom } from "./measure.testing"

/** The background of the images below. */
const BLACK = [0, 0, 0] as const

/** How many regions an image of two foreground pixels, `first` and `second`, has at `gap`. */
function regionsOfPair(first: readonly [number, number], second: readonly [number, number], gap: number): number {
  const image = marked(80, 80, BLACK, [first, second])
  return measurePixels(image, { gap }).counts.regions
}

/** The offsets of a pair against the grid that cover a whole cell of `gap` pixels. */
function offsetsOf(gap: number): number[] {
  return Array.from({ length: gap }, (_, offset) => offset)
}

describe("two pixels a gap less one apart", () => {
  const gap = 8

  test.each(offsetsOf(gap))("are one region side by side from column offset %d", (offset) => {
    expect(regionsOfPair([20 + offset, 30], [20 + offset + gap - 1, 30], gap)).toBe(1)
  })

  test.each(offsetsOf(gap))("are one region one above the other from row offset %d", (offset) => {
    expect(regionsOfPair([30, 20 + offset], [30, 20 + offset + gap - 1], gap)).toBe(1)
  })

  test.each(offsetsOf(gap))("are one region on a diagonal from offset %d", (offset) => {
    expect(regionsOfPair([20 + offset, 20 + offset], [20 + offset + gap - 1, 20 + offset + gap - 1], gap)).toBe(1)
  })

  test.each(offsetsOf(gap))("are one region on the other diagonal from offset %d", (offset) => {
    expect(regionsOfPair([20 + offset + gap - 1, 20 + offset], [20 + offset, 20 + offset + gap - 1], gap)).toBe(1)
  })
})

describe("two pixels twice the gap apart", () => {
  const gap = 8

  test.each(offsetsOf(gap))("are two regions side by side from column offset %d", (offset) => {
    expect(regionsOfPair([20 + offset, 30], [20 + offset + 2 * gap, 30], gap)).toBe(2)
  })

  test.each(offsetsOf(gap))("are two regions one above the other from row offset %d", (offset) => {
    expect(regionsOfPair([30, 20 + offset], [30, 20 + offset + 2 * gap], gap)).toBe(2)
  })

  test.each(offsetsOf(gap))("are two regions on a diagonal from offset %d", (offset) => {
    expect(regionsOfPair([20 + offset, 20 + offset], [20 + offset + 2 * gap, 20 + offset + 2 * gap], gap)).toBe(2)
  })

  test("are one region when a pixel between them joins them", () => {
    const image = marked(80, 80, BLACK, [
      [20, 30],
      [28, 30],
      [36, 30],
    ])
    expect(measurePixels(image, { gap: 8 }).counts.regions).toBe(1)
  })
})

describe("the grid", () => {
  test("joins cells that touch only at a corner", () => {
    expect(regionsOfPair([0, 0], [4, 4], 4)).toBe(1)
  })

  test("joins cells that touch along a side", () => {
    expect(regionsOfPair([1, 1], [5, 2], 4)).toBe(1)
  })

  test("keeps cells that have a cell between them apart", () => {
    expect(regionsOfPair([0, 0], [8, 8], 4)).toBe(2)
  })

  test("makes each group of touching pixels a region at gap 1", () => {
    const image = marked(12, 8, BLACK, [
      [0, 0],
      [1, 1],
      [2, 1],
      [2, 2],
      [5, 0],
      [5, 1],
      [8, 5],
      [10, 5],
      [9, 6],
    ])
    expect(measurePixels(image, { gap: 1 }).regions.map((region) => region.pixels)).toEqual([4, 3, 2])
  })

  test("is cut to the image, so a gap wider than it makes one region", () => {
    const image = marked(5, 5, BLACK, [
      [0, 0],
      [4, 4],
    ])
    const measures = measurePixels(image, { gap: 256 })
    expect(measures.counts.regions).toBe(1)
    expect(measures.regions[0]!.box).toEqual({ x: 0, y: 0, width: 5, height: 5 })
  })

  test("takes a last column and row of cells narrower than the gap", () => {
    const image = marked(10, 10, BLACK, [
      [0, 0],
      [9, 9],
      [9, 0],
    ])
    expect(measurePixels(image, { gap: 4 }).counts.regions).toBe(3)
  })
})

describe("the regions listed", () => {
  test("are ordered by pixels, then by the top of the box, then by its left", () => {
    const image = marked(64, 48, BLACK, [
      [30, 10],
      [10, 10],
      [50, 2],
      [10, 40],
      [11, 40],
    ])
    const boxes = measurePixels(image, { gap: 4 }).regions.map((region) => [
      region.pixels,
      region.box!.x,
      region.box!.y,
    ])
    expect(boxes).toEqual([
      [2, 10, 40],
      [1, 50, 2],
      [1, 10, 10],
      [1, 30, 10],
    ])
  })

  test("have a box tight around their pixels and not around their cells", () => {
    const image = flat(60, 60, BLACK)
    fillBlock(image, 21, 22, 5, 3, [255, 255, 255])
    const region = measurePixels(image, { gap: 16 }).regions[0]!
    expect(region.box).toEqual({ x: 21, y: 22, width: 5, height: 3 })
    expect(region.pixels).toBe(15)
  })

  test("are 20 at most, with the others counted and the cut said", () => {
    const marks = Array.from({ length: 25 }, (_, index): [number, number] => [
      20 + (index % 5) * 40,
      20 + Math.floor(index / 5) * 40,
    ])
    const measures = measurePixels(marked(220, 220, BLACK, marks))
    expect(measures.regions).toHaveLength(MAX_REGIONS)
    expect(measures.counts.regions).toBe(25)
    expect(measures.cut).toEqual({ regions: 5 })
    expect(measures.foreground.pixels).toBe(25)
  })

  test("are all given, with no cut, when there are exactly 20", () => {
    const marks = Array.from({ length: 20 }, (_, index): [number, number] => [
      20 + (index % 5) * 40,
      20 + Math.floor(index / 5) * 40,
    ])
    const measures = measurePixels(marked(220, 220, BLACK, marks))
    expect(measures.regions).toHaveLength(20)
    expect("cut" in measures).toBe(false)
  })

  test("hold every pixel of the foreground between them", () => {
    const next = seededRandom(7)
    const image = flat(300, 200, BLACK)
    for (let block = 0; block < 12; block++) {
      fillBlock(image, next(280), next(180), 1 + next(20), 1 + next(20), [200, next(256), 9])
    }
    const measures = measurePixels(image)
    expect(measures.counts.regions).toBeLessThanOrEqual(MAX_REGIONS)
    const total = measures.regions.reduce((sum, region) => sum + region.pixels, 0)
    expect(total).toBe(measures.foreground.pixels)
  })
})
