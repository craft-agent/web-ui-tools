import { describe, expect, test } from "bun:test"
import { keepDigits, shareOf } from "./share"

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

describe("keepDigits", () => {
  test("keeps six significant digits of a ratio above 1", () => {
    expect(keepDigits(16.51824183536946)).toBe(16.5182)
  })

  test("leaves a value of fewer digits as it is", () => {
    expect(keepDigits(21)).toBe(21)
  })
})
