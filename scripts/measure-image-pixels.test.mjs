import { describe, expect, test } from "bun:test"
import { alphaOf, colorsOf, contrastOf, cornersOf, measuresOf, paintedRaw } from "./measure-image-pixels.mjs"

/** Raw RGBA from colors given as `[r, g, b, a]`, one for each pixel. */
const rawOf = (...pixels) => Uint8Array.from(pixels.flat())
const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]
const RED = [255, 0, 0, 255]

describe("cornersOf", () => {
  test("gives the four corner pixels of an image of several rows", () => {
    const raw = rawOf(WHITE, RED, BLACK, [1, 2, 3, 4], WHITE, WHITE)
    const corners = cornersOf(raw, 3, 2)
    expect(corners.top_left).toEqual({ hex: "#ffffff", alpha: 255 })
    expect(corners.top_right).toEqual({ hex: "#000000", alpha: 255 })
    expect(corners.bottom_left).toEqual({ hex: "#010203", alpha: 4 })
    expect(corners.bottom_right).toEqual({ hex: "#ffffff", alpha: 255 })
  })

  test("gives the one pixel of an image of one pixel for every corner", () => {
    const corners = cornersOf(rawOf(RED), 1, 1)
    expect(Object.values(corners)).toEqual(Array(4).fill({ hex: "#ff0000", alpha: 255 }))
  })
})

describe("colorsOf", () => {
  test("counts exact colors, the most common first and equal counts by value", () => {
    const colors = colorsOf(rawOf(RED, WHITE, WHITE, BLACK, RED))
    expect(colors.map(({ hex, alpha, pixels }) => [hex, alpha, pixels])).toEqual([
      ["#ff0000", 255, 2],
      ["#ffffff", 255, 2],
      ["#000000", 255, 1],
    ])
  })

  test("tells two colors of the same rgb and another alpha apart", () => {
    expect(colorsOf(rawOf([1, 2, 3, 255], [1, 2, 3, 128])).length).toBe(2)
  })
})

describe("alphaOf", () => {
  test("gives the lowest and the highest alpha and how many pixels are not opaque", () => {
    expect(alphaOf(rawOf(WHITE, [0, 0, 0, 0], [0, 0, 0, 128], WHITE))).toEqual({ min: 0, max: 255, not_opaque: 2 })
  })

  test("is 255 and 255 with none for an opaque image", () => {
    expect(alphaOf(rawOf(WHITE, RED))).toEqual({ min: 255, max: 255, not_opaque: 0 })
  })
})

describe("contrastOf", () => {
  test("is 21 for black on white, either way round", () => {
    expect(contrastOf("#000000", "#ffffff")).toBe(21)
    expect(contrastOf("#ffffff", "#000000")).toBe(21)
  })

  test("is 1 for two equal colors", () => {
    expect(contrastOf("#336699", "#336699")).toBe(1)
  })

  test("gives the WCAG ratio of a known pair, kept to six significant digits", () => {
    expect(contrastOf("#767676", "#ffffff")).toBeCloseTo(4.54, 2)
    expect(String(contrastOf("#767676", "#ffffff")).replace(".", "").length).toBeLessThanOrEqual(6)
  })
})

describe("measuresOf", () => {
  test("measures an image with a ground and a foreground", () => {
    const raw = rawOf(WHITE, WHITE, WHITE, WHITE, RED, RED, WHITE, WHITE, BLACK)
    const measures = measuresOf(raw, 3, 3)
    expect(measures.colors.map((color) => color.pixels)).toEqual([6, 2, 1])
    expect(measures.background).toEqual({ hex: "#ffffff", alpha: 255, pixels: 6, tied: false })
    expect(measures.foreground.pixels).toBe(3)
    expect(measures.foreground.box).toEqual([1, 1, 2, 2])
    expect(measures.foreground.color).toEqual({ hex: "#ff0000", alpha: 255, pixels: 2 })
    expect(measures.foreground.tied).toBe(false)
    expect(measures.foreground.contrast).toBe(contrastOf("#ff0000", "#ffffff"))
  })

  test("says there is no foreground for an image of one color", () => {
    const { foreground, background } = measuresOf(rawOf(WHITE, WHITE), 2, 1)
    expect(foreground).toEqual({ pixels: 0, box: null, color: null, tied: false, contrast: null })
    expect(background.tied).toBe(false)
  })

  test("says when two colors are equally the most common", () => {
    const { background, foreground } = measuresOf(rawOf(WHITE, BLACK), 2, 1)
    expect(background.tied).toBe(true)
    expect(foreground.pixels).toBe(1)
  })

  test("says when two foreground colors are equally common", () => {
    const { foreground } = measuresOf(rawOf(WHITE, WHITE, WHITE, RED, BLACK), 5, 1)
    expect(foreground.tied).toBe(true)
  })

  test("takes a difference in alpha alone as foreground, and gives no contrast with a color that is not opaque", () => {
    const { foreground } = measuresOf(rawOf(WHITE, [255, 255, 255, 254], WHITE), 3, 1)
    expect(foreground.pixels).toBe(1)
    expect(foreground.box).toEqual([1, 0, 1, 1])
    expect(foreground.contrast).toBeNull()
  })

  test("takes a stray pixel one level off the ground as foreground", () => {
    const raw = new Uint8Array(4 * 4 * 4).fill(255)
    raw[(2 * 4 + 3) * 4] = 254
    const { foreground } = measuresOf(raw, 4, 4)
    expect(foreground.box).toEqual([3, 2, 1, 1])
  })

  test("refuses bytes that are not the size", () => {
    expect(() => measuresOf(rawOf(WHITE), 2, 1)).toThrow("not 2x1")
  })
})

describe("paintedRaw", () => {
  const spec = (form, ground, parts, width = 4, height = 2) => ({ form, width, height, ground, parts })
  const hexes = (raw) => [...colorsOf(raw)].map((color) => `${color.hex}@${color.alpha}`)

  test("paints the ground, then each part in order, a later one over an earlier one", () => {
    const raw = paintedRaw(
      spec("rgba8", WHITE, [
        { box: [0, 0, 2, 2], color: RED },
        { box: [1, 0, 2, 1], color: BLACK },
      ]),
    )
    expect(Array.from(raw.slice(0, 4 * 4))).toEqual([...RED, ...BLACK, ...BLACK, ...WHITE])
    expect(Array.from(raw.slice(4 * 4, 4 * 8))).toEqual([...RED, ...RED, ...WHITE, ...WHITE])
  })

  test("blends nothing: a half-transparent part replaces the ground", () => {
    const raw = paintedRaw(spec("rgba8", WHITE, [{ box: [0, 0, 1, 1], color: [10, 20, 30, 128] }]))
    expect(Array.from(raw.slice(0, 4))).toEqual([10, 20, 30, 128])
  })

  test("cuts a part to the image", () => {
    const raw = paintedRaw(spec("rgb8", WHITE, [{ box: [3, 1, 5, 5], color: RED }]))
    expect(hexes(raw).sort()).toEqual(["#ff0000@255", "#ffffff@255"])
    expect(colorsOf(raw).find((color) => color.hex === "#ff0000").pixels).toBe(1)
  })

  test("makes a form without alpha opaque", () => {
    expect(hexes(paintedRaw(spec("rgb8", [1, 2, 3, 0], [])))).toEqual(["#010203@255"])
  })

  test("takes the red of a grey form, and the alpha only of the form that has one", () => {
    expect(hexes(paintedRaw(spec("grey8", [7, 99, 99, 0], [])))).toEqual(["#070707@255"])
    expect(hexes(paintedRaw(spec("grey-alpha8", [7, 99, 99, 9], [])))).toEqual(["#070707@9"])
  })

  test("takes the upper byte of a 16-bit sample, not the rounded one", () => {
    expect(hexes(paintedRaw(spec("grey16", 0x80ff, [])))).toEqual(["#808080@255"])
    expect(hexes(paintedRaw(spec("grey16", 0x01ff, [])))).toEqual(["#010101@255"])
    expect(hexes(paintedRaw(spec("grey16", 0xffff, [])))).toEqual(["#ffffff@255"])
  })

  test("makes a bilevel color black or white", () => {
    expect(
      hexes(paintedRaw(spec("bilevel", [255, 255, 255, 255], [{ box: [0, 0, 1, 1], color: [0, 0, 0, 255] }]))),
    ).toEqual(["#ffffff@255", "#000000@255"])
  })
})
