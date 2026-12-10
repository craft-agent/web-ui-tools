import { BYTES_PER_PIXEL, CHANNEL_MAX } from "./rgba"
import type { AlphaRange } from "./types"

/** The lowest and the highest alpha of `rgba`'s pixels, and how many pixels have an alpha under 255. */
export function alphaRangeOf(rgba: Uint8Array): AlphaRange {
  let min = CHANNEL_MAX
  let max = 0
  let notOpaque = 0
  for (let offset = 3; offset < rgba.length; offset += BYTES_PER_PIXEL) {
    const alpha = rgba[offset]!
    if (alpha < min) min = alpha
    if (alpha > max) max = alpha
    if (alpha < CHANNEL_MAX) notOpaque++
  }
  return { min, max, not_opaque: notOpaque }
}
