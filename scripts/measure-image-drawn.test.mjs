import { describe, expect, test } from "bun:test"
import { DRAWN } from "./measure-image-drawn.mjs"
import { colorsOf, measuresOf, paintedRaw } from "./measure-image-pixels.mjs"

const FORMS = ["rgb8", "rgba8", "palette", "grey8", "grey-alpha8", "grey16", "bilevel"]
const ALPHA_FORMS = ["rgba8", "palette", "grey-alpha8"]
const ofForm = (form) => DRAWN.filter((image) => image.form === form)
const opaque = (color) => (Array.isArray(color) ? color[3] === 255 : true)

describe("DRAWN", () => {
  test("holds 60 to 100 images with names that are unique and fit a file name", () => {
    expect(DRAWN.length).toBeGreaterThanOrEqual(60)
    expect(DRAWN.length).toBeLessThanOrEqual(100)
    expect(new Set(DRAWN.map((image) => image.name)).size).toBe(DRAWN.length)
    for (const { name } of DRAWN) expect(name).toMatch(/^[a-z0-9-]+$/)
  })

  test("draws every form, each in the same kinds of image", () => {
    for (const form of FORMS) expect(ofForm(form).length).toBeGreaterThanOrEqual(12)
    expect(DRAWN.every((image) => FORMS.includes(image.form))).toBe(true)
  })

  test("has the sizes: one pixel, a few, uneven, and a card of 1200x630", () => {
    const sizes = new Set(DRAWN.map((image) => `${image.width}x${image.height}`))
    for (const size of ["1x1", "3x2", "5x4", "33x27", "1200x630"]) expect(sizes.has(size)).toBe(true)
  })

  test("has a ground with no part, rectangles that overlap, and a part at each edge and in a corner", () => {
    for (const form of FORMS) {
      const images = ofForm(form)
      expect(images.some((image) => image.parts.length === 0)).toBe(true)
      expect(images.some((image) => image.parts.length >= 3)).toBe(true)
      expect(
        images.some(({ width, height, parts }) =>
          [
            parts.some(({ box }) => box[0] === 0),
            parts.some(({ box }) => box[1] === 0),
            parts.some(({ box }) => box[0] + box[2] === width),
            parts.some(({ box }) => box[1] + box[3] === height),
          ].every(Boolean),
        ),
      ).toBe(true)
    }
  })

  test("keeps every part inside its image", () => {
    for (const { name, width, height, parts } of DRAWN) {
      for (const {
        box: [x, y, w, h],
      } of parts) {
        expect([name, x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height]).toEqual([name, true])
      }
    }
  })

  test("has half-transparent and fully transparent parts in the forms that hold alpha, and no alpha in the others", () => {
    for (const form of ALPHA_FORMS) {
      const colors = ofForm(form).flatMap((image) => [image.ground, ...image.parts.map((part) => part.color)])
      expect(colors.some((color) => color[3] === 128)).toBe(true)
      expect(colors.some((color) => color[3] === 0)).toBe(true)
    }
    for (const form of FORMS.filter((one) => !ALPHA_FORMS.includes(one))) {
      for (const image of ofForm(form))
        expect([image.name, [image.ground, ...image.parts.map((p) => p.color)].every(opaque)]).toEqual([
          image.name,
          true,
        ])
    }
  })

  test("gives a grey form colors with one grey, and a palette image at most 256 colors", () => {
    for (const form of ["grey8", "grey-alpha8", "bilevel"]) {
      for (const image of ofForm(form)) {
        for (const color of [image.ground, ...image.parts.map((part) => part.color)])
          expect(color[0] === color[1] && color[1] === color[2]).toBe(true)
      }
    }
    for (const image of ofForm("palette"))
      expect(
        new Set([image.ground, ...image.parts.map((part) => String(part.color))].map(String)).size,
      ).toBeLessThanOrEqual(256)
  })

  test("has a part of a color one level off the ground, in the 8-bit forms and in 16 bits", () => {
    for (const form of FORMS.filter((one) => one !== "bilevel")) {
      const image = ofForm(form).find((one) => one.name.endsWith("-near"))
      expect(measuresOf(paintedRaw(image), image.width, image.height).foreground.pixels).toBeGreaterThan(0)
    }
  })

  test("has samples of 16 bits whose upper byte is not what rounding to 8 bits gives", () => {
    const samples = ofForm("grey16").flatMap((image) => [image.ground, ...image.parts.map((part) => part.color)])
    const differing = samples.filter((sample) => sample >> 8 !== (sample + 0x80) >> 8)
    expect(differing).toContain(0x80ff)
    expect(differing.length).toBeGreaterThanOrEqual(3)
  })

  test("has an image of two colors equally common in every form", () => {
    for (const form of FORMS) {
      const tied = ofForm(form).filter((image) => {
        const [first, second] = colorsOf(paintedRaw(image))
        return second !== undefined && first.pixels === second.pixels
      })
      expect(tied.length).toBeGreaterThanOrEqual(1)
    }
  })

  test("has images with no foreground at all because the parts take the ground's color in 8 bits", () => {
    const image = DRAWN.find((one) => one.name === "grey16-same-upper-byte")
    expect(measuresOf(paintedRaw(image), image.width, image.height).foreground.pixels).toBe(0)
  })
})
