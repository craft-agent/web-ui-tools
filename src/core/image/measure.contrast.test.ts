import { describe, expect, test } from "bun:test"
import { contrastRatio } from "./measure/contrast"
import { rgbaOfKey } from "./measure/rgba"
import { keepDigits } from "../share"
import { pixelOf } from "./measure.testing"

/** The color of "#rrggbb" as the measure reads it. */
function colorOf(hex: string) {
  const [red, green, blue] = pixelOf(hex)
  return { red, green, blue, alpha: 255 }
}

/** Pairs of colors with their ratio kept to six significant digits, computed apart from the code under test. */
const REFERENCE: readonly (readonly [string, string, number])[] = [
  ["#ffffff", "#000000", 21],
  ["#ffffff", "#ffffff", 1],
  ["#ffffff", "#0b1f3a", 16.5182],
  ["#767676", "#ffffff", 4.54222],
  ["#777777", "#ffffff", 4.47809],
  ["#0f2542", "#0b1f3a", 1.07259],
  ["#f6f6f6", "#ffffff", 1.08071],
  ["#ff0000", "#0b1f3a", 4.13113],
  ["#0a0a0a", "#000000", 1.06071],
  ["#fefefe", "#ffffff", 1.00855],
]

describe("contrastRatio", () => {
  test.each(REFERENCE)("%s against %s is %f", (first, second, expected) => {
    expect(keepDigits(contrastRatio(colorOf(first), colorOf(second)))).toBe(expected)
  })

  test.each(REFERENCE)("%s and %s give the same ratio in either order", (first, second) => {
    expect(contrastRatio(colorOf(first), colorOf(second))).toBe(contrastRatio(colorOf(second), colorOf(first)))
  })

  test("is not cut to six digits itself", () => {
    expect(contrastRatio(colorOf("#ffffff"), colorOf("#0b1f3a"))).toBeCloseTo(16.51824183536946, 12)
  })

  test("does not read alpha", () => {
    expect(contrastRatio({ ...colorOf("#ffffff"), alpha: 3 }, colorOf("#000000"))).toBe(21)
  })
})

describe("rgbaOfKey", () => {
  test("reads red first and alpha last", () => {
    expect(rgbaOfKey(0xff_00_80_7f)).toEqual({ red: 255, green: 0, blue: 128, alpha: 127 })
  })
})
