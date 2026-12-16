import { describe, expect, test } from "bun:test"
import {
  ANSWER,
  MEASURES,
  REFUSAL,
  compareMeasures,
  refusalOf,
  viewOfPixels,
  viewOfTool,
} from "./measure-image-compare.mjs"
import { contrastOf, measuresOf } from "./measure-image-pixels.mjs"

const WHITE = [255, 255, 255, 255]
const BLACK = [0, 0, 0, 255]
const RED = [255, 0, 0, 255]
/** A 3x2 image with a white ground and a red mark of two pixels. */
const MARKED = [WHITE, WHITE, WHITE, WHITE, RED, RED]
const rawOf = (pixels) => Uint8Array.from(pixels.flat())
const measures = (pixels, width, height) => measuresOf(rawOf(pixels), width, height)

/** The result of the tool for pixels, as the tool prints it, with changes. */
function resultFor(pixels, width, height, change = {}) {
  const m = measures(pixels, width, height)
  const part = ({ hex, alpha, pixels: count }) => ({ hex, alpha, pixels: count, share: 0.5 })
  const [x, y, w, h] = m.foreground.box ?? []
  return {
    type: "png",
    width,
    height,
    colors: m.colors.slice(0, 8).map(part),
    background: part(m.background),
    corners: Object.fromEntries(
      Object.entries(m.corners).map(([name, color]) => [name, { ...color, background: true }]),
    ),
    foreground: {
      pixels: m.foreground.pixels,
      ...(m.foreground.box && { box: { x, y, width: w, height: h } }),
      ...(m.foreground.color && { color: part(m.foreground.color) }),
      ...(m.foreground.contrast !== null && { contrast: m.foreground.contrast }),
    },
    alpha: m.alpha,
    counts: { pixels: width * height, colors: m.colors.length, foreground: m.foreground.pixels, regions: 1 },
    ...change,
  }
}

const answersOf = (result, pixels, width, height) =>
  Object.fromEntries(
    compareMeasures(viewOfTool(result), measures(pixels, width, height)).map((answer) => [answer.measure, answer]),
  )

describe("compareMeasures", () => {
  test("gives one answer for each measure, in order, and agrees where the tool says what the pixels hold", () => {
    const answers = compareMeasures(viewOfTool(resultFor(MARKED, 3, 2)), measures(MARKED, 3, 2))
    expect(answers.map((one) => one.measure)).toEqual(MEASURES)
    expect(answers.map((one) => one.answer)).toEqual(Array(MEASURES.length).fill(ANSWER.agree))
  })

  test("tells a size that differs, with both values", () => {
    const answer = answersOf(resultFor(MARKED, 3, 2, { width: 2 }), MARKED, 3, 2).size
    expect(answer).toEqual({ measure: "size", answer: ANSWER.differ, left: "2x2", right: "3x2" })
  })

  test("tells a corner that differs and names only the corners that do", () => {
    const result = resultFor(MARKED, 3, 2)
    result.corners.bottom_right = { hex: "#00ff00", alpha: 255, background: false }
    const answer = answersOf(result, MARKED, 3, 2).corners
    expect(answer.answer).toBe(ANSWER.differ)
    expect(answer.left).toBe("bottom_right #00ff00@255")
    expect(answer.right).toBe("bottom_right #ff0000@255")
  })

  test("tells alpha that differs and a count of colors that differs", () => {
    const result = resultFor(MARKED, 3, 2, { alpha: { min: 255, max: 255, not_opaque: 1 } })
    result.counts.colors = 3
    const answers = answersOf(result, MARKED, 3, 2)
    expect(answers.alpha.answer).toBe(ANSWER.differ)
    expect(answers.alpha.left).toBe("min 255, max 255, 1 not opaque")
    expect(answers.colors_count).toEqual({ measure: "colors_count", answer: ANSWER.differ, left: 3, right: 2 })
  })

  test("tells common colors that differ by their pixel counts", () => {
    const result = resultFor(MARKED, 3, 2)
    result.colors[1].pixels = 1
    expect(answersOf(result, MARKED, 3, 2).common_colors.answer).toBe(ANSWER.differ)
  })

  test("compares the color at a rank only when no other color has that count", () => {
    const pixels = [WHITE, WHITE, WHITE, RED, BLACK, [0, 0, 255, 255]]
    const swapped = resultFor(pixels, 3, 2)
    swapped.colors = [swapped.colors[0], swapped.colors[3], swapped.colors[2], swapped.colors[1]]
    expect(answersOf(swapped, pixels, 3, 2).common_colors.answer).toBe(ANSWER.agree)
    const wrong = resultFor(MARKED, 3, 2)
    wrong.colors[1].hex = "#00ff00"
    expect(answersOf(wrong, MARKED, 3, 2).common_colors.answer).toBe(ANSWER.differ)
  })

  test("leaves the background and the whole foreground uncompared on a tie", () => {
    const tied = [WHITE, BLACK]
    const answers = answersOf(resultFor(tied, 2, 1), tied, 2, 1)
    for (const measure of MEASURES.slice(5))
      expect(answers[measure]).toEqual({ measure, answer: ANSWER.notCompared, why: "tie" })
    expect(answers.common_colors.answer).toBe(ANSWER.agree)
  })

  test("tells a foreground that differs: its pixels, its box and its color", () => {
    const result = resultFor(MARKED, 3, 2)
    result.foreground.pixels = 3
    result.foreground.box = { x: 0, y: 1, width: 3, height: 1 }
    result.foreground.color = { hex: "#0000ff", alpha: 255, pixels: 2 }
    const answers = answersOf(result, MARKED, 3, 2)
    expect(answers.foreground_pixels).toEqual({
      measure: "foreground_pixels",
      answer: ANSWER.differ,
      left: 3,
      right: 2,
    })
    expect(answers.foreground_box).toEqual({
      measure: "foreground_box",
      answer: ANSWER.differ,
      left: "0,1,3,1",
      right: "1,1,2,1",
    })
    expect(answers.foreground_color.answer).toBe(ANSWER.differ)
  })

  test("takes no box on both sides for an image with no foreground", () => {
    const flat = [WHITE, WHITE]
    const answers = answersOf(resultFor(flat, 2, 1), flat, 2, 1)
    expect(answers.foreground_box).toEqual({
      measure: "foreground_box",
      answer: ANSWER.agree,
      left: "none",
      right: "none",
    })
    expect(answers.foreground_color).toEqual({
      measure: "foreground_color",
      answer: ANSWER.notCompared,
      why: "no foreground",
    })
    expect(answers.contrast.answer).toBe(ANSWER.notCompared)
  })

  test("does not compare the color of a foreground whose colors are equally common", () => {
    const pixels = [WHITE, WHITE, WHITE, RED, BLACK]
    const answers = answersOf(resultFor(pixels, 5, 1), pixels, 5, 1)
    expect(answers.foreground_color).toEqual({ measure: "foreground_color", answer: ANSWER.notCompared, why: "tie" })
    expect(answers.contrast.why).toBe("tie")
    expect(answers.foreground_pixels.answer).toBe(ANSWER.agree)
  })

  test("compares the contrast when the tool gives one, and counts one given by a side alone as a difference", () => {
    const wrong = resultFor(MARKED, 3, 2)
    wrong.foreground.contrast = contrastOf("#ff0000", "#ffffff") + 0.001
    expect(answersOf(wrong, MARKED, 3, 2).contrast.answer).toBe(ANSWER.differ)
    const missing = resultFor(MARKED, 3, 2)
    delete missing.foreground.contrast
    expect(answersOf(missing, MARKED, 3, 2).contrast).toEqual({
      measure: "contrast",
      answer: ANSWER.differ,
      left: "none",
      right: String(contrastOf("#ff0000", "#ffffff")),
    })
    const faint = [WHITE, WHITE, WHITE, WHITE, [255, 0, 0, 128], [255, 0, 0, 128]]
    const given = resultFor(faint, 3, 2)
    given.foreground.contrast = 5
    expect(answersOf(given, faint, 3, 2).contrast).toEqual({
      measure: "contrast",
      answer: ANSWER.differ,
      left: "5",
      right: "none",
    })
  })

  test("does not compare a contrast that neither side gives when a color is not opaque", () => {
    const faint = [WHITE, WHITE, WHITE, WHITE, [255, 0, 0, 128], [255, 0, 0, 128]]
    const answers = answersOf(resultFor(faint, 3, 2), faint, 3, 2)
    expect(answers.contrast).toEqual({ measure: "contrast", answer: ANSWER.notCompared, why: "a color is not opaque" })
    expect(answers.foreground_color.answer).toBe(ANSWER.agree)
  })

  test("holds a reader's pixels against what was drawn through the same view", () => {
    const view = viewOfPixels(measures(MARKED, 3, 2))
    expect(compareMeasures(view, measures(MARKED, 3, 2)).every((one) => one.answer === ANSWER.agree)).toBe(true)
    const other = [WHITE, WHITE, WHITE, WHITE, RED, BLACK]
    expect(compareMeasures(view, measures(other, 3, 2)).some((one) => one.answer === ANSWER.differ)).toBe(true)
  })
})

describe("viewOfTool", () => {
  test("reads the box and the contrast, and takes a null contrast for none", () => {
    const result = resultFor(MARKED, 3, 2)
    result.foreground.contrast = null
    const { foreground } = viewOfTool(result)
    expect(foreground.box).toEqual([1, 1, 2, 1])
    expect(foreground.contrast).toBeNull()
  })
})

describe("refusalOf", () => {
  test("names who refused a file, or nothing when both read it", () => {
    expect(refusalOf(true, true)).toBe(REFUSAL.both)
    expect(refusalOf(true, false)).toBe(REFUSAL.tool)
    expect(refusalOf(false, true)).toBe(REFUSAL.reader)
    expect(refusalOf(false, false)).toBeNull()
  })
})
