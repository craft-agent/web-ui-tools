import { describe, expect, test } from "bun:test"
import { CHANGED, PANEL_TOP, colorAt, composed, flatImage, imageOf, panelLeft, type Pixel } from "./compare.testing"

/** The pixel most of these tests fill an image with. */
const BASE: Pixel = [100, 150, 200, 255]

/** The color of pixel (`x`, `y`) of panel `panel` (0 baseline, 1 current, 2 difference) of a sheet whose panels are `width` wide. */
function panelAt(sheet: Parameters<typeof colorAt>[0], width: number, panel: number, x: number, y: number): number[] {
  return colorAt(sheet, panelLeft(width, panel) + x, PANEL_TOP + y)
}

describe("a changed pixel", () => {
  test("has the changed color in the difference and its own colors in the other panels", async () => {
    const baseline = flatImage(4, 3, BASE)
    const current = imageOf(4, 3, (x, y) => (x === 2 && y === 1 ? [10, 20, 30, 255] : BASE))
    const { sheet } = await composed(baseline, current, 0)
    expect(panelAt(sheet, 4, 0, 2, 1)).toEqual([100, 150, 200])
    expect(panelAt(sheet, 4, 1, 2, 1)).toEqual([10, 20, 30])
    expect(panelAt(sheet, 4, 2, 2, 1)).toEqual(CHANGED)
  })

  test("an unchanged pixel is the current one in grey, faded toward white", async () => {
    const { sheet } = await composed(flatImage(4, 3, BASE), flatImage(4, 3, BASE), 0)
    // Grey (77 * 100 + 150 * 150 + 29 * 200) >> 8 is 140, and 255 - ((255 - 140) >> 2) is 227.
    expect(panelAt(sheet, 4, 2, 0, 0)).toEqual([227, 227, 227])
    expect(panelAt(sheet, 4, 2, 3, 2)).toEqual([227, 227, 227])
  })

  test("follows the threshold", async () => {
    const current = flatImage(2, 2, [101, 150, 200, 255])
    expect(panelAt((await composed(flatImage(2, 2, BASE), current, 0)).sheet, 2, 2, 1, 1)).toEqual(CHANGED)
    expect(panelAt((await composed(flatImage(2, 2, BASE), current, 1)).sheet, 2, 2, 1, 1)).toEqual([227, 227, 227])
  })
})

describe("an area only one image covers", () => {
  test("is hatched in the panel of the other and changed in the difference", async () => {
    const { sheet } = await composed(flatImage(4, 3, BASE), flatImage(4, 5, BASE), 0)
    expect(panelAt(sheet, 4, 0, 0, 2)).toEqual([100, 150, 200])
    expect(panelAt(sheet, 4, 0, 0, 3)).toEqual([200, 200, 200])
    expect(panelAt(sheet, 4, 0, 3, 3)).toEqual([224, 224, 224])
    expect(panelAt(sheet, 4, 0, 0, 4)).toEqual([224, 224, 224])
    expect(panelAt(sheet, 4, 1, 0, 4)).toEqual([100, 150, 200])
    expect(panelAt(sheet, 4, 2, 0, 3)).toEqual(CHANGED)
    expect(panelAt(sheet, 4, 2, 3, 4)).toEqual(CHANGED)
    expect(panelAt(sheet, 4, 2, 3, 2)).toEqual([227, 227, 227])
  })

  test("hatches the current panel where only the baseline reaches", async () => {
    const { sheet } = await composed(flatImage(6, 2, BASE), flatImage(2, 2, BASE), 0)
    expect(panelAt(sheet, 6, 1, 1, 0)).toEqual([100, 150, 200])
    expect(panelAt(sheet, 6, 1, 2, 0)).toEqual([200, 200, 200])
    expect(panelAt(sheet, 6, 1, 4, 0)).toEqual([224, 224, 224])
    expect(panelAt(sheet, 6, 2, 5, 1)).toEqual(CHANGED)
    expect(panelAt(sheet, 6, 2, 1, 1)).toEqual([227, 227, 227])
  })

  test("is changed in the difference whatever its color, and the corner neither covers is hatched in all three", async () => {
    const { sheet } = await composed(flatImage(5, 2, [255, 255, 255, 255]), flatImage(2, 5, [255, 255, 255, 255]), 0)
    expect(panelAt(sheet, 5, 2, 4, 0)).toEqual(CHANGED)
    expect(panelAt(sheet, 5, 2, 0, 4)).toEqual(CHANGED)
    expect(panelAt(sheet, 5, 1, 4, 0)).toEqual([224, 224, 224])
    for (const panel of [0, 1, 2]) {
      expect(panelAt(sheet, 5, panel, 4, 4)).toEqual([200, 200, 200])
      expect(panelAt(sheet, 5, panel, 3, 4)).toEqual([224, 224, 224])
    }
  })
})

describe("a pixel with alpha", () => {
  test("is shown composited over white in the first two panels, and its grey in the third", async () => {
    const pixel: Pixel = [200, 100, 0, 64]
    const { sheet } = await composed(flatImage(2, 2, pixel), flatImage(2, 2, pixel), 0)
    expect(panelAt(sheet, 2, 0, 1, 1)).toEqual([241, 216, 191])
    expect(panelAt(sheet, 2, 1, 1, 1)).toEqual([241, 216, 191])
    // Grey (77 * 241 + 150 * 216 + 29 * 191) >> 8 is 220, and 255 - ((255 - 220) >> 2) is 247.
    expect(panelAt(sheet, 2, 2, 1, 1)).toEqual([247, 247, 247])
  })

  test("a half-transparent black is the mid grey over white", async () => {
    const { sheet } = await composed(flatImage(1, 1, [0, 0, 0, 128]), flatImage(1, 1, [0, 0, 0, 128]), 0)
    expect(panelAt(sheet, 1, 0, 0, 0)).toEqual([127, 127, 127])
  })

  test("a fully transparent pixel is white, and an opaque one is shown as it is", async () => {
    const { sheet } = await composed(
      imageOf(2, 1, (x) => (x === 0 ? [9, 9, 9, 0] : [9, 8, 7, 255])),
      flatImage(2, 1, BASE),
      0,
    )
    expect(panelAt(sheet, 2, 0, 0, 0)).toEqual([255, 255, 255])
    expect(panelAt(sheet, 2, 0, 1, 0)).toEqual([9, 8, 7])
  })
})
