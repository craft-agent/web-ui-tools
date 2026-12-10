import { SIGNATURE, isPng, readChunk } from "./chunks"
import { PngError, damaged } from "./error"

/** What the first chunk of a PNG states about its image. */
export interface PngHeader {
  readonly width: number
  readonly height: number
  readonly bitDepth: 1 | 2 | 4 | 8 | 16
  readonly colorType: 0 | 2 | 3 | 4 | 6
  readonly interlaced: boolean
}

/** The length of an `IHDR` chunk's data. */
export const HEADER_LENGTH = 13

/** The largest width or height the specification allows. */
export const MAX_SIDE = 0x7fffffff

/** The bit depths each color type allows. */
const DEPTHS: Readonly<Record<PngHeader["colorType"], readonly number[]>> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
}

/** The samples each color type stores for one pixel. */
const CHANNELS: Readonly<Record<PngHeader["colorType"], number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

/** The samples the header's color type stores for one pixel. */
function channelsOf(header: PngHeader): number {
  return CHANNELS[header.colorType]
}

/** The bytes the filters step over: those of one pixel, and one at least. */
export function filterStep(header: PngHeader): number {
  return Math.ceil((channelsOf(header) * header.bitDepth) / 8)
}

/** The bytes of a row of `width` pixels, without its filter byte. */
export function rowLength(header: PngHeader, width: number): number {
  return Math.ceil((width * channelsOf(header) * header.bitDepth) / 8)
}

/** The header of a PNG, from its signature and its IHDR chunk alone. Throws PngError. */
export function readPngHeader(bytes: Uint8Array): PngHeader {
  if (!isPng(bytes)) throw new PngError("not_png", "The bytes are not a PNG file.")
  const chunk = readChunk(bytes, SIGNATURE.length)
  if (chunk.type !== "IHDR" || chunk.data.length !== HEADER_LENGTH) {
    throw damaged("The first chunk is not a 13-byte IHDR.")
  }
  const view = new DataView(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength)
  const width = view.getUint32(0)
  const height = view.getUint32(4)
  const [bitDepth, colorType, compression, filter, interlace] = chunk.data.subarray(8)
  if (width === 0 || height === 0) throw damaged("The image has a width or a height of 0.")
  if (width > MAX_SIDE || height > MAX_SIDE) throw damaged("The image is wider or taller than a PNG allows.")
  if (!Object.hasOwn(DEPTHS, colorType)) throw damaged("The color type is not one a PNG has.")
  if (!DEPTHS[colorType as PngHeader["colorType"]].includes(bitDepth)) {
    throw damaged("The bit depth does not go with the color type.")
  }
  if (compression !== 0) throw damaged("The compression method is not 0.")
  if (filter !== 0) throw damaged("The filter method is not 0.")
  if (interlace !== 0 && interlace !== 1) throw damaged("The interlace method is not 0 or 1.")
  return {
    width,
    height,
    bitDepth: bitDepth as PngHeader["bitDepth"],
    colorType: colorType as PngHeader["colorType"],
    interlaced: interlace === 1,
  }
}
