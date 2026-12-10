import type { Color } from "./types"

/** The largest value of a channel, and the alpha of an opaque pixel. */
export const CHANNEL_MAX = 255

/** The bytes of one pixel: one for each channel. */
export const BYTES_PER_PIXEL = 4

/** The bits of one channel. */
const CHANNEL_BITS = 8

/** The distinct values of one channel. */
export const CHANNEL_VALUES = 256

/** The number of base-16 digits that write one channel. */
const HEX_DIGITS = 2

/** A pixel's four channels. */
export interface Rgba {
  readonly red: number
  readonly green: number
  readonly blue: number
  readonly alpha: number
}

/** The color `key` stands for: red, green, blue and alpha as one unsigned 32-bit number, red first. */
export function rgbaOfKey(key: number): Rgba {
  return {
    red: key >>> (3 * CHANNEL_BITS),
    green: (key >>> (2 * CHANNEL_BITS)) & CHANNEL_MAX,
    blue: (key >>> CHANNEL_BITS) & CHANNEL_MAX,
    alpha: key & CHANNEL_MAX,
  }
}

/** The pixel at byte `offset` of `rgba`. */
export function rgbaAt(rgba: Uint8Array, offset: number): Rgba {
  return { red: rgba[offset]!, green: rgba[offset + 1]!, blue: rgba[offset + 2]!, alpha: rgba[offset + 3]! }
}

/** The color's red, green and blue as "#rrggbb" in lowercase. */
export function hexOf(color: Rgba): string {
  const digits = [color.red, color.green, color.blue].map((value) => value.toString(16).padStart(HEX_DIGITS, "0"))
  return `#${digits.join("")}`
}

/** The color as a result gives it: its hex and its alpha. */
export function colorOf(color: Rgba): Color {
  return { hex: hexOf(color), alpha: color.alpha }
}
