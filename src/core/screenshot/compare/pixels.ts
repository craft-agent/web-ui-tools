import type { PngImage } from "../../png/decode"
import type { PngHeader } from "../../png/header"
import { MAX_IMAGE_PIXELS } from "../../png/limit"

/** The longest side of the rectangle a pair is compared over. */
export const MAX_SIDE = 32_767

/** The significant digits a share keeps. */
const SHARE_DIGITS = 6

/** The rectangle that covers both images of a pair, each placed at its top left. */
export interface Rectangle {
  readonly width: number
  readonly height: number
  readonly pixels: number
}

/** The rectangle that covers both images of a pair. */
export function rectangleOf(baseline: PngHeader, current: PngHeader): Rectangle {
  const width = Math.max(baseline.width, current.width)
  const height = Math.max(baseline.height, current.height)
  return { width, height, pixels: width * height }
}

/** Whether a pair's rectangle is one a comparison takes: at most MAX_IMAGE_PIXELS, and MAX_SIDE on a side. */
export function withinLimits(rectangle: Rectangle): boolean {
  return rectangle.pixels <= MAX_IMAGE_PIXELS && rectangle.width <= MAX_SIDE && rectangle.height <= MAX_SIDE
}

/** The pixels of `rgba` as 32-bit words, or undefined when its first byte is not on a word. */
function wordsOf(rgba: Uint8Array): Uint32Array | undefined {
  return rgba.byteOffset % 4 === 0 ? new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2) : undefined
}

/** Whether the pixels at byte `i` of `baseline` and byte `j` of `current` differ by more than `threshold` in any channel. */
function moved(baseline: Uint8Array, i: number, current: Uint8Array, j: number, threshold: number): boolean {
  return (
    Math.abs(baseline[i]! - current[j]!) > threshold ||
    Math.abs(baseline[i + 1]! - current[j + 1]!) > threshold ||
    Math.abs(baseline[i + 2]! - current[j + 2]!) > threshold ||
    Math.abs(baseline[i + 3]! - current[j + 3]!) > threshold
  )
}

/**
 * How many pixels of row `y` of the rectangle changed, marking each in `mask` when one is given. The pixels
 * that only one image has are counted as a run, and the ones neither has are not changed.
 */
function changedInRow(
  baseline: PngImage,
  current: PngImage,
  y: number,
  threshold: number,
  mask: Uint8Array | undefined,
): number {
  const { width: baselineWidth, height: baselineHeight } = baseline.header
  const { width: currentWidth, height: currentHeight } = current.header
  const baselineCovers = y < baselineHeight ? baselineWidth : 0
  const currentCovers = y < currentHeight ? currentWidth : 0
  const shared = Math.min(baselineCovers, currentCovers)
  const covered = Math.max(baselineCovers, currentCovers)
  if (mask !== undefined) {
    mask.fill(1, shared, covered)
    mask.fill(0, covered, Math.max(baselineWidth, currentWidth))
  }
  let changed = covered - shared
  const baselineFirst = y * baselineWidth
  const currentFirst = y * currentWidth
  const baselineWords = wordsOf(baseline.rgba)
  const currentWords = wordsOf(current.rgba)
  for (let x = 0; x < shared; x++) {
    const i = baselineFirst + x
    const j = currentFirst + x
    let hit: boolean
    if (baselineWords !== undefined && currentWords !== undefined) {
      hit =
        baselineWords[i] !== currentWords[j] &&
        (threshold === 0 || moved(baseline.rgba, i * 4, current.rgba, j * 4, threshold))
    } else {
      hit = moved(baseline.rgba, i * 4, current.rgba, j * 4, threshold)
    }
    if (hit) changed++
    if (mask !== undefined) mask[x] = hit ? 1 : 0
  }
  return changed
}

/**
 * Marks the changed pixels of row `y` of the rectangle in `mask` (one byte per pixel of the rectangle's
 * width: 1 changed, 0 not), and gives how many there are.
 */
export function markRow(baseline: PngImage, current: PngImage, y: number, threshold: number, mask: Uint8Array): number {
  return changedInRow(baseline, current, y, threshold, mask)
}

/** How many pixels of the rectangle changed. */
export function countChanged(baseline: PngImage, current: PngImage, threshold: number): number {
  const { height } = rectangleOf(baseline.header, current.header)
  let changed = 0
  for (let y = 0; y < height; y++) changed += changedInRow(baseline, current, y, threshold, undefined)
  return changed
}

/** The share of changed pixels, kept to six significant digits. */
export function shareOf(changed: number, pixels: number): number {
  return Number((changed / pixels).toPrecision(SHARE_DIGITS))
}
