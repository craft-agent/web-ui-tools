import { describe, expect, test } from "bun:test"
import type { PngImage } from "../../png/decode"
import { BACKGROUND, PANEL_TOP, colorAt, composed, flatImage, panelLeft as left } from "./compare.testing"

/** The first row of the strip above the panels. */
const STRIP_TOP = 16

/** The first row of ink in the names. */
const LABEL_TOP = 20

/** The last row of ink in the names. */
const LABEL_BOTTOM = 33

/** The color of the names. */
const LETTER = [34, 34, 34]

/** Whether pixel (`x`, `y`) of the sheet has the color of the names. */
function isInk(sheet: PngImage, x: number, y: number): boolean {
  return colorAt(sheet, x, y).every((channel, index) => channel === LETTER[index])
}

/** The sheet of a flat pair of `width` by 2 pixels. */
async function sheetOfWidth(width: number): Promise<PngImage> {
  return (await composed(flatImage(width, 2, [100, 150, 200, 255]), flatImage(width, 2, [100, 150, 200, 255]), 0)).sheet
}

describe("the strip above a panel", () => {
  test("holds ink only in the rows of the names and inside the panels' widths", async () => {
    const width = 40
    const sheet = await sheetOfWidth(width)
    const inked = [0, 0, 0]
    for (let y = STRIP_TOP; y < PANEL_TOP; y++) {
      for (let x = 0; x < sheet.header.width; x++) {
        if (!isInk(sheet, x, y)) continue
        const panel = [0, 1, 2].find((index) => x >= left(width, index) && x < left(width, index) + width)
        expect(panel).toBeDefined()
        expect(y).toBeGreaterThanOrEqual(LABEL_TOP)
        expect(y).toBeLessThanOrEqual(LABEL_BOTTOM)
        inked[panel!]!++
      }
    }
    expect(inked.every((count) => count > 20)).toBe(true)
  })

  test("is clipped at the panel's width when the panel is narrower than the word", async () => {
    const width = 3
    const sheet = await sheetOfWidth(width)
    for (const panel of [0, 1, 2]) {
      let inside = 0
      for (let y = STRIP_TOP; y < PANEL_TOP; y++) {
        for (let x = left(width, panel); x < left(width, panel) + width + 16; x++) {
          if (!isInk(sheet, x, y)) continue
          expect(x).toBeLessThan(left(width, panel) + width)
          inside++
        }
      }
      expect(inside).toBeGreaterThan(0)
    }
  })

  test("leaves the gap after a one-pixel panel without ink", async () => {
    const sheet = await sheetOfWidth(1)
    for (let y = STRIP_TOP; y < PANEL_TOP; y++) expect(isInk(sheet, left(1, 1) - 1, y)).toBe(false)
  })
})

describe("the names", () => {
  test("start at the panel's left edge, drawn at twice the size of a 5 by 7 glyph", async () => {
    const width = 40
    const sheet = await sheetOfWidth(width)
    // The b of baseline: a stem of its first column down all seven glyph rows, each two pixels high and wide.
    for (let y = LABEL_TOP; y <= LABEL_BOTTOM; y++) {
      expect(isInk(sheet, left(width, 0), y)).toBe(true)
      expect(isInk(sheet, left(width, 0) + 1, y)).toBe(true)
    }
    expect(colorAt(sheet, left(width, 0) + 2, LABEL_TOP)).toEqual(BACKGROUND)
    expect(colorAt(sheet, left(width, 0) + 2, LABEL_TOP + 2)).toEqual(BACKGROUND)
    expect(isInk(sheet, left(width, 0) + 2, LABEL_TOP + 4)).toBe(true)
    expect(isInk(sheet, left(width, 0) + 3, LABEL_TOP + 5)).toBe(true)
    expect(colorAt(sheet, left(width, 0), LABEL_TOP - 1)).toEqual(BACKGROUND)
    expect(colorAt(sheet, left(width, 0), LABEL_BOTTOM + 1)).toEqual(BACKGROUND)
  })

  test("space the letters by a glyph column and a half", async () => {
    const width = 40
    const sheet = await sheetOfWidth(width)
    // The a of baseline starts 12 pixels in; its second row of cells, ".###.", inks its second column.
    expect(isInk(sheet, left(width, 0) + 14, LABEL_TOP + 4)).toBe(true)
    expect(colorAt(sheet, left(width, 0) + 12, LABEL_TOP + 4)).toEqual(BACKGROUND)
    expect(colorAt(sheet, left(width, 0) + 10, LABEL_TOP + 4)).not.toEqual(LETTER)
  })

  test("are baseline, current and difference", async () => {
    const width = 40
    const sheet = await sheetOfWidth(width)
    // The first letters b, c and d: their first column is a stem, empty above row 3, and d's last column starts at the top.
    expect(isInk(sheet, left(width, 0), LABEL_TOP)).toBe(true)
    expect(isInk(sheet, left(width, 1), LABEL_TOP)).toBe(false)
    expect(isInk(sheet, left(width, 1), LABEL_TOP + 6)).toBe(true)
    expect(isInk(sheet, left(width, 2), LABEL_TOP)).toBe(false)
    expect(isInk(sheet, left(width, 2) + 8, LABEL_TOP)).toBe(true)
    expect(isInk(sheet, left(width, 2), LABEL_TOP + 8)).toBe(true)
  })

  test("are drawn whole when the panel is wide enough", async () => {
    const width = 130
    const sheet = await sheetOfWidth(width)
    // The last e of difference starts 108 pixels in, and its third row of cells inks its second column.
    expect(isInk(sheet, left(width, 2) + 110, LABEL_TOP + 4)).toBe(true)
  })
})
