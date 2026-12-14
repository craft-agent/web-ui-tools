/** The colors of the forms that hold three channels, by role: `ground`, two opaque parts `a` and `b`, `near` one level off. */
const COLOR_PALETTE = {
  ground: [255, 255, 255, 255],
  a: [220, 30, 30, 255],
  b: [20, 60, 200, 255],
  near: [254, 255, 255, 255],
}
/** The colors of the forms that hold one channel, by the same roles. */
const GREY_PALETTE = {
  ground: [255, 255, 255, 255],
  a: [64, 64, 64, 255],
  b: [128, 128, 128, 255],
  near: [254, 254, 254, 255],
}
/** The colors each form draws with, by role: `ground`, two opaque parts `a` and `b`, `near` one level off the ground. */
const PALETTES = {
  rgb8: COLOR_PALETTE,
  rgba8: COLOR_PALETTE,
  palette: COLOR_PALETTE,
  grey8: GREY_PALETTE,
  "grey-alpha8": GREY_PALETTE,
  grey16: { ground: 0xffff, a: 0x4021, b: 0x80ff, near: 0xfeff },
  bilevel: { ground: [255, 255, 255, 255], a: [0, 0, 0, 255], b: [0, 0, 0, 255], near: [0, 0, 0, 255] },
}
/** The forms that hold alpha: they get the half-transparent and the fully transparent parts. */
const ALPHA_FORMS = ["rgba8", "palette", "grey-alpha8"]
/** The half-transparent and fully transparent colors of the forms that hold three channels. */
const COLOR_ALPHA = { half: [30, 120, 60, 128], clear: [0, 0, 0, 0] }
/** Half-transparent and fully transparent colors, by form: grey where the form holds one channel. */
const ALPHA_COLORS = {
  rgba8: COLOR_ALPHA,
  palette: COLOR_ALPHA,
  "grey-alpha8": { half: [64, 64, 64, 128], clear: [0, 0, 0, 0] },
}
/** The size of the card, in pixels. */
const CARD = [1200, 630]
/** The samples of a 16-bit grey whose upper byte differs from what rounding to 8 bits gives. */
const UPPER_BYTE = { ground: 0x80ff, lower: 0x7fff, tiny: 0x01ff, same: 0x8000, zero: 0x00ff }

/** A part: a color over a box of `[x, y, width, height]`. */
const part = (box, color) => ({ box, color })

/** The images of one form that every form is drawn in: each a name, a size and what is drawn on it. */
function sharedScenarios({ ground, a, b, near }) {
  return [
    ["one", [1, 1], ground, [part([0, 0, 1, 1], a)]],
    ["tiny", [3, 2], ground, [part([1, 1, 1, 1], a)]],
    ["bare", [5, 4], ground, []],
    ["rect", [40, 30], ground, [part([10, 8, 15, 10], a)]],
    ["apart", [64, 48], ground, [part([2, 2, 10, 8], a), part([40, 4, 12, 12], b), part([8, 30, 20, 14], a)]],
    ["overlap", [50, 40], ground, [part([5, 5, 25, 20], a), part([15, 12, 25, 22], b), part([20, 15, 4, 4], a)]],
    [
      "edges",
      [30, 20],
      ground,
      [part([0, 5, 3, 4], a), part([27, 5, 3, 4], b), part([10, 0, 6, 2], a), part([10, 18, 6, 2], b)],
    ],
    ["corner", [16, 16], ground, [part([0, 0, 4, 4], a), part([12, 12, 4, 4], b)]],
    ["stray", [33, 27], ground, [part([5, 4, 12, 9], a), part([30, 25, 1, 1], b)]],
    ["near", [24, 24], ground, [part([4, 4, 10, 10], near)]],
    [
      "card",
      CARD,
      ground,
      [
        part([60, 80, 700, 60], a),
        part([60, 180, 500, 30], b),
        part([60, 500, 200, 60], a),
        part([1190, 620, 1, 1], b),
      ],
    ],
    ["tie", [8, 4], ground, [part([4, 0, 4, 4], a)]],
  ]
}

/** The images only the forms that hold alpha are drawn in. */
function alphaScenarios({ ground, a }, { half, clear }) {
  return [
    ["half", [20, 20], ground, [part([5, 5, 10, 10], half)]],
    ["clear", [20, 20], clear, [part([5, 5, 10, 10], a), part([12, 12, 5, 5], [255, 255, 255, 0])]],
  ]
}

/** The 16-bit grey images whose samples' upper byte is not what rounding to 8 bits gives. */
function upperByteScenarios() {
  const { ground, lower, tiny, same, zero } = UPPER_BYTE
  return [
    ["upper-byte", [16, 16], ground, [part([2, 2, 6, 6], lower), part([9, 9, 5, 5], tiny), part([0, 12, 4, 4], zero)]],
    ["same-upper-byte", [12, 12], same, [part([3, 3, 6, 6], ground)]],
    ["rounds-up", [10, 10], 0xfeff, [part([2, 2, 4, 4], 0xffff)]],
  ]
}

/** The scenarios of a form, each as `[name, [width, height], ground, parts]`. */
function scenariosOf(form) {
  const palette = PALETTES[form]
  return [
    ...sharedScenarios(palette),
    ...(ALPHA_FORMS.includes(form) ? alphaScenarios(palette, ALPHA_COLORS[form]) : []),
    ...(form === "grey16" ? upperByteScenarios() : []),
  ]
}

/**
 * The drawn images: for each form a set of images (a ground alone, one rectangle, several apart, overlapping, at each
 * edge and in a corner, a stray pixel, a color one level off the ground, a card, two colors equally common), the forms
 * that hold alpha with half-transparent and fully transparent parts, and `grey16` with samples whose upper byte
 * differs from what rounding to 8 bits gives. Each is `{ name, form, width, height, ground, parts }`, which the reader
 * draws and the measurement paints.
 */
export const DRAWN = Object.keys(PALETTES).flatMap((form) =>
  scenariosOf(form).map(([name, [width, height], ground, parts]) => ({
    ...{ name: `${form}-${name}`, form, width, height },
    ground,
    parts,
  })),
)
