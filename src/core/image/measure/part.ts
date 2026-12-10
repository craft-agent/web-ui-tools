import { keepDigits, shareOf } from "../../share"
import { marginsOf, offsetOf } from "./box"
import type { ColorTally } from "./colors"
import { contrastRatio, isOpaque } from "./contrast"
import { colorOf, rgbaOfKey, type Rgba } from "./rgba"
import type { Box, Part } from "./types"

/** The caller's thresholds, each compared only when given. */
export interface Thresholds {
  readonly minContrast?: number
  readonly centerTolerance?: number
}

/** What a part is measured against: the image, its background and the thresholds. */
export interface PartFrame {
  readonly width: number
  readonly height: number
  readonly background: Rgba
  readonly thresholds: Thresholds
}

/** What is known of a part before it is described: its pixels, its box and its most common color. */
export interface PartSource {
  readonly pixels: number
  readonly box: Box | null
  readonly color: ColorTally | null
}

/** The part as a result gives it: its share, margins, offset and contrast, and the answers to the thresholds. */
export function describePart(source: PartSource, frame: PartFrame): Part {
  const { box, color } = source
  const { minContrast, centerTolerance } = frame.thresholds
  const margins = box === null ? null : marginsOf(box, frame.width, frame.height)
  const offset = margins === null ? null : offsetOf(margins)
  const rgba = color === null ? null : rgbaOfKey(color.key)
  const ratio =
    rgba !== null && isOpaque(rgba) && isOpaque(frame.background) ? contrastRatio(rgba, frame.background) : null
  return {
    pixels: source.pixels,
    share: shareOf(source.pixels, frame.width * frame.height),
    box,
    margins,
    offset,
    color: rgba === null || color === null ? null : { ...colorOf(rgba), pixels: color.pixels },
    contrast: ratio === null ? null : keepDigits(ratio),
    ...(minContrast !== undefined && ratio !== null ? { contrast_holds: ratio >= minContrast } : {}),
    ...(centerTolerance !== undefined && offset !== null
      ? { centered: Math.abs(offset.x) <= centerTolerance && Math.abs(offset.y) <= centerTolerance }
      : {}),
  }
}
