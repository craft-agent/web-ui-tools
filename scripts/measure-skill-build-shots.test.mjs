import { describe, expect, test } from "bun:test"
import { MOST_SLICES, SLICE_HEIGHT, slicesOf } from "./measure-skill-build-shots.mjs"

describe("slicesOf", () => {
  test("a page shorter than a slice is one slice of its height", () => {
    expect(slicesOf(900)).toEqual([{ y: 0, height: 900 }])
  })

  test("a page of exactly two slices is two whole slices", () => {
    expect(slicesOf(2 * SLICE_HEIGHT)).toEqual([
      { y: 0, height: SLICE_HEIGHT },
      { y: SLICE_HEIGHT, height: SLICE_HEIGHT },
    ])
  })

  test("the last slice holds what is left", () => {
    expect(slicesOf(SLICE_HEIGHT + 100)).toEqual([
      { y: 0, height: SLICE_HEIGHT },
      { y: SLICE_HEIGHT, height: 100 },
    ])
  })

  test("a page taller than the most is cut at the most slices", () => {
    const slices = slicesOf(10 * SLICE_HEIGHT)
    expect(slices).toHaveLength(MOST_SLICES)
    expect(slices.at(-1)).toEqual({ y: (MOST_SLICES - 1) * SLICE_HEIGHT, height: SLICE_HEIGHT })
  })

  test("an empty page still has one slice", () => {
    expect(slicesOf(0)).toHaveLength(1)
  })
})
