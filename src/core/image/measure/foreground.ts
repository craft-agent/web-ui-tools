import { BYTES_PER_PIXEL, type Rgba } from "./rgba"

/** The byte a foreground pixel has in a mask. */
export const FOREGROUND = 1

/** A mask of an image's foreground: one byte per pixel, top row first, `FOREGROUND` or 0; and how many pixels are foreground. */
export interface ForegroundMask {
  readonly mask: Uint8Array
  readonly pixels: number
}

/** Whether the pixel at byte `offset` of `rgba` differs from `background` by more than `tolerance` in red, green, blue or alpha. */
export function differsFrom(rgba: Uint8Array, offset: number, background: Rgba, tolerance: number): boolean {
  return (
    Math.abs(rgba[offset]! - background.red) > tolerance ||
    Math.abs(rgba[offset + 1]! - background.green) > tolerance ||
    Math.abs(rgba[offset + 2]! - background.blue) > tolerance ||
    Math.abs(rgba[offset + 3]! - background.alpha) > tolerance
  )
}

/** Whether `color` differs from `background` by more than `tolerance` in red, green, blue or alpha. */
export function colorDiffers(color: Rgba, background: Rgba, tolerance: number): boolean {
  return (
    Math.abs(color.red - background.red) > tolerance ||
    Math.abs(color.green - background.green) > tolerance ||
    Math.abs(color.blue - background.blue) > tolerance ||
    Math.abs(color.alpha - background.alpha) > tolerance
  )
}

/** The pixels of `rgba` as 32-bit words, or undefined when its first byte is not on a word. */
function wordsOf(rgba: Uint8Array): Uint32Array | undefined {
  return rgba.byteOffset % BYTES_PER_PIXEL === 0
    ? new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.length >> 2)
    : undefined
}

/** `color` as the 32-bit word a pixel of that color is in `wordsOf`. */
function wordOf(color: Rgba): number {
  return new Uint32Array(Uint8Array.of(color.red, color.green, color.blue, color.alpha).buffer)[0]!
}

/** The foreground of `rgba`: every pixel that differs from `background` by more than `tolerance` in red, green, blue or alpha. */
export function foregroundMask(rgba: Uint8Array, background: Rgba, tolerance: number): ForegroundMask {
  const total = rgba.length >> 2
  const mask = new Uint8Array(total)
  const words = wordsOf(rgba)
  const backgroundWord = wordOf(background)
  let pixels = 0
  for (let i = 0; i < total; i++) {
    if (words !== undefined && words[i] === backgroundWord) continue
    if (differsFrom(rgba, i * BYTES_PER_PIXEL, background, tolerance)) {
      mask[i] = FOREGROUND
      pixels++
    }
  }
  return { mask, pixels }
}
