import { CHANNEL_MAX, CHANNEL_VALUES, type Rgba } from "./rgba"

/** The sRGB value, from 0 to 1, up to which the linear part of the transfer curve holds. */
const LINEAR_LIMIT = 0.04045

/** The divisor of the linear part of the sRGB transfer curve. */
const LINEAR_DIVISOR = 12.92

/** The offset and the divisor that begin the power part of the sRGB transfer curve. */
const POWER_OFFSET = 0.055
const POWER_DIVISOR = 1.055

/** The exponent of the power part of the sRGB transfer curve. */
const POWER_EXPONENT = 2.4

/** The weights of red, green and blue in the relative luminance. */
const RED_WEIGHT = 0.2126
const GREEN_WEIGHT = 0.7152
const BLUE_WEIGHT = 0.0722

/** The flare WCAG adds to both luminances of a ratio. */
const FLARE = 0.05

/** The linear light of each value of a channel. */
const LINEAR_LIGHT = Float64Array.from({ length: CHANNEL_VALUES }, (_, value) => {
  const level = value / CHANNEL_MAX
  return level <= LINEAR_LIMIT ? level / LINEAR_DIVISOR : ((level + POWER_OFFSET) / POWER_DIVISOR) ** POWER_EXPONENT
})

/** The relative luminance of a color's red, green and blue, from 0 to 1. */
function luminanceOf(color: Rgba): number {
  return (
    RED_WEIGHT * LINEAR_LIGHT[color.red]! +
    GREEN_WEIGHT * LINEAR_LIGHT[color.green]! +
    BLUE_WEIGHT * LINEAR_LIGHT[color.blue]!
  )
}

/** Whether a color is opaque, so that it shows nothing behind it. */
export function isOpaque(color: Rgba): boolean {
  return color.alpha === CHANNEL_MAX
}

/** The WCAG 2 contrast ratio of two colors' red, green and blue, from 1 to 21, whichever is lighter; alpha is not read. */
export function contrastRatio(first: Rgba, second: Rgba): number {
  const a = luminanceOf(first)
  const b = luminanceOf(second)
  return (Math.max(a, b) + FLARE) / (Math.min(a, b) + FLARE)
}
