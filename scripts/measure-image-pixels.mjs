/** How many bytes a pixel of raw RGBA takes. */
export const CHANNELS = 4
/** The alpha of a pixel that is not transparent at all. */
export const OPAQUE = 255
/** How many of the most common colors a result gives. */
export const COMMON = 8
/** How many significant digits a contrast ratio is kept to. */
const RATIO_DIGITS = 6
/** The corners of an image, in the order a result gives them. */
export const CORNERS = ["top_left", "top_right", "bottom_left", "bottom_right"]
/** The forms of a drawn image whose colors have no alpha of their own: it is always opaque. */
const OPAQUE_FORMS = ["rgb8", "grey8", "grey16", "bilevel"]
/** The forms whose colors are one grey, taken from the red channel of a drawn color. */
const GREY_FORMS = ["grey8", "grey-alpha8", "grey16", "bilevel"]
/** The linear-light cut and slope of the sRGB curve, its offset, its divisor and its exponent. */
const SRGB = { cut: 0.04045, slope: 12.92, offset: 0.055, divisor: 1.055, exponent: 2.4 }
/** The weights of red, green and blue in a relative luminance. */
const WEIGHTS = [0.2126, 0.7152, 0.0722]
/** What a ratio adds to a luminance before it divides. */
const FLARE = 0.05
/** The largest value of a channel. */
export const CHANNEL_MAX = 255
/** How many bits of a 16-bit sample its upper byte leaves out. */
const BYTE_BITS = 8
/** A color as a number: its four channels in one unsigned 32-bit integer. */
const pack = (red, green, blue, alpha) => ((red << 24) | (green << 16) | (blue << 8) | alpha) >>> 0

/** The color `{ hex, alpha }` a packed number stands for, `hex` as `#rrggbb` in lower case. */
export function colorOf(packed) {
  const hex = (packed >>> 8).toString(16).padStart(6, "0")
  return { hex: `#${hex}`, alpha: packed & CHANNEL_MAX }
}

/** The pixel at a place of raw RGBA, packed. */
function pixelAt(raw, index) {
  const at = index * CHANNELS
  return pack(raw[at], raw[at + 1], raw[at + 2], raw[at + 3])
}

/** The four corner pixels of raw RGBA, each as `{ hex, alpha }`. */
export function cornersOf(raw, width, height) {
  const last = width * height
  const at = { top_left: 0, top_right: width - 1, bottom_left: last - width, bottom_right: last - 1 }
  return Object.fromEntries(CORNERS.map((name) => [name, colorOf(pixelAt(raw, at[name]))]))
}

/** Every color of raw RGBA with the pixels that have exactly it, the most common first and equal counts by value. */
export function colorsOf(raw) {
  const counts = new Map()
  for (let index = 0; index < raw.length / CHANNELS; index++) {
    const key = pixelAt(raw, index)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([key, pixels]) => ({ key, ...colorOf(key), pixels }))
}

/** The lowest and highest alpha of raw RGBA, and how many pixels are not opaque. */
export function alphaOf(raw) {
  let min = CHANNEL_MAX
  let max = 0
  let notOpaque = 0
  for (let at = 3; at < raw.length; at += CHANNELS) {
    min = Math.min(min, raw[at])
    max = Math.max(max, raw[at])
    if (raw[at] !== OPAQUE) notOpaque += 1
  }
  return { min, max, not_opaque: notOpaque }
}

/** The relative luminance of an `#rrggbb` color, 0 to 1. */
function luminanceOf(hex) {
  const channels = [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16) / CHANNEL_MAX)
  const linear = channels.map((value) =>
    value <= SRGB.cut ? value / SRGB.slope : ((value + SRGB.offset) / SRGB.divisor) ** SRGB.exponent,
  )
  return linear.reduce((sum, value, at) => sum + value * WEIGHTS[at], 0)
}

/** The WCAG contrast ratio of two `#rrggbb` colors, from 1 to 21, kept to six significant digits. */
export function contrastOf(hexA, hexB) {
  const [high, low] = [luminanceOf(hexA), luminanceOf(hexB)].sort((a, b) => b - a)
  return Number(((high + FLARE) / (low + FLARE)).toPrecision(RATIO_DIGITS))
}

/** The smallest box `[x, y, width, height]` around the pixels of raw RGBA whose packed color is not `background`. */
function foregroundBox(raw, width, background) {
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1]
  for (let index = 0; index < raw.length / CHANNELS; index++) {
    if (pixelAt(raw, index) === background) continue
    const [x, y] = [index % width, Math.floor(index / width)]
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return right < 0 ? null : [left, top, right - left + 1, bottom - top + 1]
}

/** The most common color among the pixels whose packed color is not `background`, with how many colors share its count. */
function foregroundColor(colors, background) {
  const others = colors.filter((color) => color.key !== background)
  if (others.length === 0) return { color: null, tied: false }
  const [top] = others
  return { color: { hex: top.hex, alpha: top.alpha, pixels: top.pixels }, tied: others[1]?.pixels === top.pixels }
}

/**
 * Everything the measure compares, computed from raw RGBA: the `width` and `height`, the `corners`, every color in
 * `colors` (most common first), `alpha`, the `background` (the first of the colors) with `tied` when another is as
 * common, and the `foreground` at a tolerance of 0: every pixel that differs from the background in any channel. It
 * gives that foreground's `pixels`, `box` (`[x, y, width, height]` or nothing), `color` (its most common) with
 * `tied` when another foreground color is as common, and the `contrast` of that color to the background, which is
 * nothing unless both are opaque.
 */
export function measuresOf(raw, width, height) {
  if (raw.length !== width * height * CHANNELS) throw new Error(`${raw.length} bytes are not ${width}x${height} pixels`)
  const colors = colorsOf(raw)
  const [first] = colors
  const background = { hex: first.hex, alpha: first.alpha, pixels: first.pixels }
  const pixels = width * height - first.pixels
  const { color, tied } = foregroundColor(colors, first.key)
  const opaque = color !== null && color.alpha === OPAQUE && background.alpha === OPAQUE
  return {
    width,
    height,
    corners: cornersOf(raw, width, height),
    colors,
    alpha: alphaOf(raw),
    background: { ...background, tied: colors[1]?.pixels === first.pixels },
    foreground: {
      pixels,
      box: pixels === 0 ? null : foregroundBox(raw, width, first.key),
      color,
      tied,
      contrast: opaque ? contrastOf(color.hex, background.hex) : null,
    },
  }
}

/** The sample a drawn color gives in a form, as the packed color of 8-bit RGBA: what the image holds by construction. */
function paintedColor(form, color) {
  if (form === "grey16") {
    const grey = color >> BYTE_BITS
    return pack(grey, grey, grey, OPAQUE)
  }
  const [red, green, blue, alpha] = color
  if (form === "bilevel") {
    const grey = red ? CHANNEL_MAX : 0
    return pack(grey, grey, grey, OPAQUE)
  }
  const alphaOfForm = OPAQUE_FORMS.includes(form) ? OPAQUE : alpha
  return GREY_FORMS.includes(form) ? pack(red, red, red, alphaOfForm) : pack(red, green, blue, alphaOfForm)
}

/** Paints a box of `[x, y, width, height]`, cut to the image, with a packed color. */
function fillBox(raw, width, height, box, packed) {
  const [x, y, boxWidth, boxHeight] = box
  const bytes = [packed >>> 24, (packed >>> 16) & CHANNEL_MAX, (packed >>> 8) & CHANNEL_MAX, packed & CHANNEL_MAX]
  for (let row = Math.max(y, 0); row < Math.min(y + boxHeight, height); row++) {
    for (let column = Math.max(x, 0); column < Math.min(x + boxWidth, width); column++) {
      raw.set(bytes, (row * width + column) * CHANNELS)
    }
  }
}

/**
 * The raw RGBA of a drawn image: the ground, then each part in order, a later part covering an earlier one and
 * nothing blended. A form without alpha is opaque, a grey form takes its red, and `grey16` takes the upper byte of its
 * 16-bit sample.
 */
export function paintedRaw({ form, width, height, ground, parts }) {
  const raw = new Uint8Array(width * height * CHANNELS)
  fillBox(raw, width, height, [0, 0, width, height], paintedColor(form, ground))
  for (const part of parts) fillBox(raw, width, height, part.box, paintedColor(form, part.color))
  return raw
}
