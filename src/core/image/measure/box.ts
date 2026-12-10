import type { Box, Margins, Offset } from "./types"

/** The distances of `box` to the four edges of an image of `width` by `height`. */
export function marginsOf(box: Box, width: number, height: number): Margins {
  return {
    left: box.x,
    top: box.y,
    right: width - (box.x + box.width),
    bottom: height - (box.y + box.height),
  }
}

/** A box's middle against the image's: half the difference of two opposite margins. */
export function offsetOf(margins: Margins): Offset {
  return { x: (margins.left - margins.right) / 2, y: (margins.top - margins.bottom) / 2 }
}
