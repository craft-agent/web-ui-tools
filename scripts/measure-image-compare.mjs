import { COMMON, CORNERS } from "./measure-image-pixels.mjs"

/** The measures a result is held against, in the order they are told. */
export const MEASURES = [
  ...["size", "corners", "alpha", "colors_count", "common_colors", "background"],
  ...["foreground_pixels", "foreground_box", "foreground_color", "contrast"],
]
/** The three answers to one measure. */
export const ANSWER = { agree: "agree", differ: "differ", notCompared: "not_compared" }
/** What happens to a file that one side or both refuse. */
export const REFUSAL = { both: "both_refuse", tool: "tool_alone_refuses", reader: "reader_alone_refuses" }
/** Why a measure was not compared. */
export const WHY = {
  tie: "tie",
  noForeground: "no foreground",
  notOpaque: "a color is not opaque",
}

/** A color as one text: `#rrggbb@alpha`, and `xN` for the pixels that have exactly it where there are any. */
function colorText(color) {
  const base = `${color.hex}@${color.alpha}`
  return color.pixels === undefined ? base : `${base} x${color.pixels}`
}

/** The view of a `measure` result: the values the comparison reads, in the shape `viewOfPixels` gives. */
export function viewOfTool(result) {
  const { foreground } = result
  const box = foreground.box
  return {
    width: result.width,
    height: result.height,
    corners: Object.fromEntries(CORNERS.map((name) => [name, pick(result.corners[name])])),
    alpha: { min: result.alpha.min, max: result.alpha.max, not_opaque: result.alpha.not_opaque },
    colors_count: result.counts.colors,
    common: result.colors.map(pick),
    background: pick(result.background),
    foreground: {
      pixels: foreground.pixels,
      box: box ? [box.x, box.y, box.width, box.height] : null,
      color: foreground.color ? pick(foreground.color) : null,
      contrast: typeof foreground.contrast === "number" ? foreground.contrast : null,
    },
  }
}

/** A color's `hex`, `alpha` and, where it has them, `pixels`. */
function pick({ hex, alpha, pixels }) {
  return pixels === undefined ? { hex, alpha } : { hex, alpha, pixels }
}

/** The view of the measures of pixels (see `measuresOf`), in the shape `viewOfTool` gives. */
export function viewOfPixels(measures) {
  const { foreground } = measures
  return {
    width: measures.width,
    height: measures.height,
    corners: measures.corners,
    alpha: measures.alpha,
    colors_count: measures.colors.length,
    common: measures.colors.slice(0, COMMON).map(pick),
    background: pick(measures.background),
    foreground: {
      pixels: foreground.pixels,
      box: foreground.box,
      color: foreground.color,
      contrast: foreground.contrast,
    },
  }
}

/** An answer of `agree` or `differ` for two values, each told as the text it is printed with. */
function decided(measure, same, left, right) {
  return { measure, answer: same ? ANSWER.agree : ANSWER.differ, left, right }
}

/** An answer for a measure that could not be compared, with why. */
function undecided(measure, why) {
  return { measure, answer: ANSWER.notCompared, why }
}

/** Whether two colors have the same hex and alpha. */
const sameColor = (a, b) => a.hex === b.hex && a.alpha === b.alpha

/** The `common_colors` answer: the same pixel counts in the same order, and the same color where its count is its own. */
function commonAnswer(left, measures) {
  const right = measures.colors.slice(0, COMMON)
  const own = (pixels) => measures.colors.filter((color) => color.pixels === pixels).length === 1
  const counts =
    left.common.length === right.length && left.common.every((color, at) => color.pixels === right[at].pixels)
  const colors = left.common.every((color, at) => !own(right[at]?.pixels) || sameColor(color, right[at]))
  const text = (list) => list.map(colorText).join(", ")
  return decided("common_colors", counts && colors, text(left.common), text(right))
}

/** The `corners` answer: the four colors and alphas, and for a difference the corners that differ. */
function cornersAnswer(left, measures) {
  const differing = CORNERS.filter((name) => !sameColor(left.corners[name], measures.corners[name]))
  const text = (corners) => differing.map((name) => `${name} ${colorText(corners[name])}`).join(", ")
  return decided("corners", differing.length === 0, text(left.corners), text(measures.corners))
}

/** The `alpha` answer. */
function alphaAnswer(left, measures) {
  const text = ({ min, max, not_opaque: notOpaque }) => `min ${min}, max ${max}, ${notOpaque} not opaque`
  return decided("alpha", text(left.alpha) === text(measures.alpha), text(left.alpha), text(measures.alpha))
}

/** The `contrast` answer: compared when the tool gives a ratio or the pixels say both colors are opaque. */
function contrastAnswer(left, measures) {
  const right = measures.foreground
  if (right.color === null && left.foreground.contrast === null) return undecided("contrast", WHY.noForeground)
  if (right.tied) return undecided("contrast", WHY.tie)
  if (right.contrast === null && left.foreground.contrast === null) return undecided("contrast", WHY.notOpaque)
  const text = (ratio) => (ratio === null ? "none" : String(ratio))
  return decided(
    "contrast",
    left.foreground.contrast === right.contrast,
    text(left.foreground.contrast),
    text(right.contrast),
  )
}

/** The `foreground_color` answer: compared when the pixels have a foreground and no other color of it is as common. */
function foregroundColorAnswer(left, measures) {
  const right = measures.foreground
  if (right.color === null && left.foreground.color === null) return undecided("foreground_color", WHY.noForeground)
  if (right.tied) return undecided("foreground_color", WHY.tie)
  const text = (color) => (color === null ? "none" : colorText(color))
  const [a, b] = [left.foreground.color, right.color]
  const same = a !== null && b !== null && sameColor(a, b) && a.pixels === b.pixels
  return decided("foreground_color", same, text(a), text(b))
}

/**
 * Holds the `left` view of a result (`viewOfTool` or `viewOfPixels`) against the `measures` of pixels (`measuresOf`),
 * and gives one answer for each measure in `MEASURES` order: `{ measure, answer, left, right }` where the two agree
 * or differ, with both values as the text they are printed with, and `{ measure, answer, why }` where they were not
 * compared. A tie for the most common color leaves the background and everything of the foreground uncompared.
 */
export function compareMeasures(left, measures) {
  const text = (value) => `${value.width}x${value.height}`
  const answers = [
    decided("size", text(left) === text(measures), text(left), text(measures)),
    cornersAnswer(left, measures),
    alphaAnswer(left, measures),
    decided("colors_count", left.colors_count === measures.colors.length, left.colors_count, measures.colors.length),
    commonAnswer(left, measures),
  ]
  if (measures.background.tied) {
    return [...answers, ...MEASURES.slice(answers.length).map((measure) => undecided(measure, WHY.tie))]
  }
  const right = measures.foreground
  const box = (value) => (value === null ? "none" : value.join(","))
  return [
    ...answers,
    decided(
      "background",
      sameColor(left.background, measures.background) && left.background.pixels === measures.background.pixels,
      colorText(left.background),
      colorText(measures.background),
    ),
    decided("foreground_pixels", left.foreground.pixels === right.pixels, left.foreground.pixels, right.pixels),
    decided("foreground_box", box(left.foreground.box) === box(right.box), box(left.foreground.box), box(right.box)),
    foregroundColorAnswer(left, measures),
    contrastAnswer(left, measures),
  ]
}

/** What a file's refusal is when `tool` and `reader` say whether each refused it, or nothing when neither did. */
export function refusalOf(tool, reader) {
  if (tool && reader) return REFUSAL.both
  if (tool) return REFUSAL.tool
  return reader ? REFUSAL.reader : null
}

/** The answers that differ. */
export const differing = (answers) => answers.filter((one) => one.answer === ANSWER.differ)
