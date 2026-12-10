import { describe, expect, test } from "bun:test"
import {
  BACKGROUND,
  CHANGED,
  PANEL_TOP,
  colorAt,
  composed,
  flatImage,
  imageOf,
  noisyImage,
  panelLeft as left,
} from "./compare.testing"
import { MAX_SIDE, rectangleOf } from "./pixels"
import { composeSheet, sheetSize } from "./sheet"

/** What the difference panel shows for an unchanged pixel of color (`r`, `g`, `b`): its grey, faded toward white. */
function faded(r: number, g: number, b: number): number[] {
  const grey = (77 * r + 150 * g + 29 * b) >> 8
  const shade = 255 - ((255 - grey) >> 2)
  return [shade, shade, shade]
}

describe("the size of the sheet", () => {
  test.each([
    [1, 1],
    [3, 2],
    [40, 17],
    [17, 40],
  ])("agrees with the bytes written for %dx%d", async (width, height) => {
    const baseline = noisyImage(width, height, 0)
    const current = noisyImage(width + 2, height + 3, 1)
    const size = sheetSize(rectangleOf(baseline.header, current.header))
    const result = await composed(baseline, current, 0)
    expect(result.bytes).toBe(size.width * size.height * 3)
    expect(result.sheet.header.width).toBe(size.width)
    expect(result.sheet.header.height).toBe(size.height)
  })

  test("is three panels, four margins and a strip and two margins high", () => {
    expect(sheetSize({ width: 100, height: 50, pixels: 5000 })).toEqual({ width: 364, height: 106 })
  })

  test("for the largest rectangle keeps a row to about 300 KB", () => {
    const { width } = sheetSize({ width: MAX_SIDE, height: 1, pixels: MAX_SIDE })
    expect(width * 3).toBeLessThan(300_000)
  })
})

describe("the layout", () => {
  test("has a margin of 16 around, a gap of 16 between panels and the panels where they start", async () => {
    const width = 20
    const height = 10
    const { sheet } = await composed(
      flatImage(width, height, [10, 20, 30, 255]),
      flatImage(width, height, [40, 50, 60, 255]),
      0,
    )
    const panelTop = PANEL_TOP
    expect(colorAt(sheet, 0, 0)).toEqual(BACKGROUND)
    expect(colorAt(sheet, 15, panelTop)).toEqual(BACKGROUND)
    expect(colorAt(sheet, 16, panelTop - 1)).toEqual(BACKGROUND)
    for (const panel of [0, 1, 2]) {
      expect(colorAt(sheet, left(width, panel) - 1, panelTop)).toEqual(BACKGROUND)
      expect(colorAt(sheet, left(width, panel + 1) - 16, panelTop)).toEqual(BACKGROUND)
      expect(colorAt(sheet, left(width, panel), panelTop + height)).toEqual(BACKGROUND)
    }
    expect(colorAt(sheet, left(width, 0), panelTop)).toEqual([10, 20, 30])
    expect(colorAt(sheet, left(width, 0) + width - 1, panelTop + height - 1)).toEqual([10, 20, 30])
    expect(colorAt(sheet, left(width, 1), panelTop)).toEqual([40, 50, 60])
    expect(colorAt(sheet, left(width, 2), panelTop)).toEqual(CHANGED)
    expect(colorAt(sheet, sheet.header.width - 1, sheet.header.height - 1)).toEqual(BACKGROUND)
    expect(colorAt(sheet, sheet.header.width - 16, panelTop)).toEqual(BACKGROUND)
    expect(sheet.header.height).toBe(panelTop + height + 16)
  })
})

describe("the bands", () => {
  const width = 300
  const height = 2500
  /** The pixel of the baseline at (`x`, `y`). */
  const base = (x: number, y: number): [number, number, number, number] => [x % 256, y % 256, (x + y) % 256, 255]
  /** Whether the current image differs from the baseline at (`x`, `y`). */
  const differs = (x: number, y: number): boolean => (x * 7 + y * 3) % 11 === 0

  test("hand over rows that are the same whatever the band count", async () => {
    const baseline = imageOf(width, height, base)
    const current = imageOf(width, height, (x, y) =>
      differs(x, y) ? [x % 256, (y + 1) % 256, (x + y) % 256, 255] : base(x, y),
    )
    const { sheet, bands } = await composed(baseline, current, 0)
    expect(bands).toBeGreaterThan(2)
    for (let y = 0; y < height; y++) {
      for (const x of [0, 1, 149, 150, 299]) {
        const [r, g, b] = base(x, y)
        expect(colorAt(sheet, left(width, 0) + x, PANEL_TOP + y)).toEqual([r, g, b])
        const currentGreen = differs(x, y) ? (y + 1) % 256 : g
        expect(colorAt(sheet, left(width, 1) + x, PANEL_TOP + y)).toEqual([r, currentGreen, b])
        expect(colorAt(sheet, left(width, 2) + x, PANEL_TOP + y)).toEqual(differs(x, y) ? CHANGED : faded(r, g, b))
      }
    }
  })

  test("hand at least one row at a time and end with the rows that are left", async () => {
    const sizes: number[] = []
    await composeSheet(
      flatImage(width, 1500, [1, 2, 3, 255]),
      flatImage(width, 1500, [1, 2, 3, 255]),
      0,
      async (rows) => {
        sizes.push(rows.length)
      },
    )
    const rowBytes = sheetSize({ width, height: 1500, pixels: 0 }).width * 3
    expect(sizes.every((size) => size % rowBytes === 0)).toBe(true)
    expect(sizes.slice(0, -1).every((size) => size === sizes[0])).toBe(true)
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(rowBytes * (1500 + 56))
    expect(sizes.length).toBeGreaterThan(1)
  })
})
