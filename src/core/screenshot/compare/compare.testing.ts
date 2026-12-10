import { joinBytes } from "../../png/chunks"
import { decodePng, type PngImage } from "../../png/decode"
import { createPngWriter, encodePng } from "../../png/writer"
import { rectangleOf } from "./pixels"
import { composeSheet, sheetSize } from "./sheet"

/** The color of a sheet's background. */
export const BACKGROUND = [236, 236, 236]

/** The color of a changed pixel in a sheet's difference panel. */
export const CHANGED = [230, 0, 60]

/** The row at which the panels start in a sheet. */
export const PANEL_TOP = 40

/** The pixel at which panel `panel` starts in a sheet whose panels are `width` wide. */
export function panelLeft(width: number, panel: number): number {
  return 16 + panel * (width + 16)
}

/** The red, green, blue and alpha of a pixel. */
export type Pixel = readonly [number, number, number, number]

/** An image of `width` by `height` pixels, each given by `pixel(x, y)`. */
export function imageOf(width: number, height: number, pixel: (x: number, y: number) => Pixel): PngImage {
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rgba.set(pixel(x, y), (y * width + x) * 4)
  }
  return { header: { width, height, bitDepth: 8, colorType: 6, interlaced: false }, rgba }
}

/** An image of one color. */
export function flatImage(width: number, height: number, pixel: Pixel): PngImage {
  return imageOf(width, height, () => pixel)
}

/** The PNG bytes of an image. */
export async function pngBytesOf(image: PngImage): Promise<Uint8Array> {
  return encodePng({ width: image.header.width, height: image.header.height, channels: 4, data: image.rgba })
}

/** A number from `x`, `y` and `k` that is always the same for the same three. */
function hashOf(x: number, y: number, k: number): number {
  const mixed = Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ Math.imul(k + 1, 83492791)
  return Math.imul(mixed, 2654435761) >>> 0
}

/**
 * An image of noise that is the same at every size where it overlaps. `variant` 0 is the base; any other
 * moves each channel of about a third of the pixels by -3 to 4, so thresholds 0 to 4 each count differently.
 */
export function noisyImage(width: number, height: number, variant: number): PngImage {
  return imageOf(width, height, (x, y) => {
    const moves = variant !== 0 && (hashOf(x, y, 100 + variant) >>> 20) % 3 === 0
    const channel = (c: number): number =>
      8 + ((hashOf(x, y, c) >>> 20) % 240) + (moves ? (hashOf(x, y, 200 + c) >>> 29) - 3 : 0)
    return [channel(0), channel(1), channel(2), channel(3)]
  })
}

/** The sheet of a pair, written through the PNG writer and read back, with what `composeSheet` handed over. */
export interface Composed {
  readonly sheet: PngImage
  /** The bytes of every band, added up. */
  readonly bytes: number
  /** The calls to `write`. */
  readonly bands: number
}

/** Composes the sheet of a pair through the PNG writer and reads the PNG back. */
export async function composed(baseline: PngImage, current: PngImage, threshold: number): Promise<Composed> {
  const size = sheetSize(rectangleOf(baseline.header, current.header))
  const pieces: Uint8Array[] = []
  const writer = createPngWriter({ ...size, channels: 3 }, async (bytes) => void pieces.push(bytes))
  let bytes = 0
  let bands = 0
  await composeSheet(baseline, current, threshold, async (rows) => {
    bytes += rows.length
    bands++
    await writer.write(rows)
  })
  await writer.end()
  return { sheet: decodePng(joinBytes(pieces)), bytes, bands }
}

/** The red, green and blue of pixel (`x`, `y`) of a decoded sheet. */
export function colorAt(sheet: PngImage, x: number, y: number): number[] {
  const at = (y * sheet.header.width + x) * 4
  return [sheet.rgba[at]!, sheet.rgba[at + 1]!, sheet.rgba[at + 2]!]
}
