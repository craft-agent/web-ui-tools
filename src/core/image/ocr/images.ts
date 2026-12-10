import { open } from "node:fs/promises"
import { join } from "node:path"
import { createPngWriter } from "../../png/writer"
import type { MeasuredImage } from "../measure"
import { FOREGROUND as FOREGROUND_BYTE } from "../measure/foreground"
import { BYTES_PER_PIXEL, CHANNEL_MAX } from "../measure/rgba"

/** The name of the image as it is, which is also the name of its file. */
export const ORIGINAL = "original"
/** The name of the foreground, black on white, which is also the name of its file. */
export const FOREGROUND = "foreground"

/** The two images an OCR program is handed. */
export type OcrImageName = typeof ORIGINAL | typeof FOREGROUND

/** The extension of the files the program is handed. */
const EXTENSION = ".png"
/** The mode of those files: the image may hold what a person would not share. */
const FILE_MODE = 0o600
/** The samples of a pixel of the files: red, green and blue. */
const RGB_CHANNELS = 3
/** About how many bytes of RGB a band holds, so no image is held whole as RGB. */
const BAND_BYTES = 1_048_576
/** The most rows a band holds, so a tall narrow image is written in several bands too. */
const BAND_ROWS = 1024

/** The path of the file of an image in `dir`. */
function pathOf(dir: string, name: OcrImageName): string {
  return join(dir, `${name}${EXTENSION}`)
}

/** Writes an RGB PNG of `size` to `path`, band by band: `fill` writes the rows from `top` up to `bottom` into `rgb`. */
async function writeRgb(
  path: string,
  size: { readonly width: number; readonly height: number },
  fill: (rgb: Uint8Array, top: number, bottom: number) => void,
): Promise<string> {
  const rowBytes = size.width * RGB_CHANNELS
  const bandRows = Math.max(1, Math.min(BAND_ROWS, Math.floor(BAND_BYTES / rowBytes)))
  const file = await open(path, "wx", FILE_MODE)
  try {
    const writer = createPngWriter({ ...size, channels: RGB_CHANNELS }, async (bytes) => {
      await file.write(bytes)
    })
    for (let top = 0; top < size.height; top += bandRows) {
      const bottom = Math.min(top + bandRows, size.height)
      const rgb = new Uint8Array((bottom - top) * rowBytes)
      fill(rgb, top, bottom)
      await writer.write(rgb)
    }
    await writer.end()
  } finally {
    await file.close()
  }
  return path
}

/**
 * Writes the image as it is to `original.png` in `dir`: 8-bit RGB, each pixel composited over white by its alpha.
 * Gives the file's path.
 */
export function writeOriginal(dir: string, image: MeasuredImage): Promise<string> {
  const { width, rgba } = image
  return writeRgb(pathOf(dir, ORIGINAL), image, (rgb, top, bottom) => {
    let from = top * width * BYTES_PER_PIXEL
    let to = 0
    for (let pixel = 0; pixel < (bottom - top) * width; pixel++) {
      const alpha = rgba[from + RGB_CHANNELS]!
      for (let channel = 0; channel < RGB_CHANNELS; channel++) {
        rgb[to++] = Math.round((rgba[from + channel]! * alpha + CHANNEL_MAX * (CHANNEL_MAX - alpha)) / CHANNEL_MAX)
      }
      from += BYTES_PER_PIXEL
    }
  })
}

/**
 * Writes the foreground to `foreground.png` in `dir`: 8-bit RGB, black where `mask` holds a foreground pixel and white
 * elsewhere. `mask` is one byte per pixel, top row first. Gives the file's path.
 */
export function writeForeground(
  dir: string,
  size: { readonly width: number; readonly height: number },
  mask: Uint8Array,
): Promise<string> {
  return writeRgb(pathOf(dir, FOREGROUND), size, (rgb, top, bottom) => {
    const first = top * size.width
    const count = (bottom - top) * size.width
    rgb.fill(CHANNEL_MAX)
    for (let pixel = 0; pixel < count; pixel++) {
      if (mask[first + pixel] === FOREGROUND_BYTE) rgb.fill(0, pixel * RGB_CHANNELS, (pixel + 1) * RGB_CHANNELS)
    }
  })
}

/** Whether the background covers at least half of the image: `pixels` is all its pixels. */
export function coversHalf(foregroundPixels: number, pixels: number): boolean {
  return pixels - foregroundPixels >= pixels / 2
}
