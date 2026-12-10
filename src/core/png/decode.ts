import { inflateSync } from "node:zlib"
import { readChunks } from "./chunks"
import { readColors } from "./colors"
import { damaged, PngError } from "./error"
import { rowExpanderOf } from "./expand"
import { filterStep, readPngHeader, rowLength, type PngHeader } from "./header"
import { MAX_IMAGE_PIXELS } from "./limit"
import { dataLength, passesOf } from "./passes"
import { splitChunks } from "./parts"
import { unfilterRows } from "./unfilter"

/** An image read from a PNG: its header and its pixels. */
export interface PngImage {
  readonly header: PngHeader
  /** 8-bit RGBA, row by row from the top: `width * height * 4` bytes. */
  readonly rgba: Uint8Array
}

/** The code `node:zlib` gives an error when the data runs past `maxOutputLength`. */
const TOO_LONG = "ERR_BUFFER_TOO_LARGE"

/** The code `node:zlib` gives an error when the stream ends before its last block. */
const TRUNCATED = "Z_BUF_ERROR"

/** The bytes the image data inflates to, which must be exactly `expected` of them. Throws PngError. */
function inflateImageData(imageData: Uint8Array, expected: number): Uint8Array {
  let data: Uint8Array
  try {
    data = inflateSync(imageData, { maxOutputLength: expected })
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined
    if (code === TOO_LONG) throw damaged("The IDAT data holds more bytes than the header needs.")
    if (code === TRUNCATED) throw damaged("The IDAT data ends early.")
    throw damaged("The IDAT data does not inflate.")
  }
  if (data.length !== expected) throw damaged("The IDAT data holds fewer bytes than the header needs.")
  return data
}

/** The whole image as 8-bit RGBA. Throws PngError. `maxPixels` defaults to MAX_IMAGE_PIXELS. */
export function decodePng(bytes: Uint8Array, options: { readonly maxPixels?: number } = {}): PngImage {
  const header = readPngHeader(bytes)
  if (header.width * header.height > (options.maxPixels ?? MAX_IMAGE_PIXELS)) {
    throw new PngError("too_large", "The image has more pixels than the limit allows.")
  }
  const parts = splitChunks(readChunks(bytes))
  const colors = readColors(header, parts)
  const passes = passesOf(header)
  const data = inflateImageData(parts.imageData, dataLength(header, passes))
  const rgba = new Uint8Array(header.width * header.height * 4)
  const expand = rowExpanderOf(header, colors)
  const step = filterStep(header)
  let offset = 0
  for (const pass of passes) {
    const length = rowLength(header, pass.width)
    unfilterRows(data, offset, pass.height, length, step)
    for (let row = 0; row < pass.height; row++) {
      const outStart = ((pass.y + row * pass.stepY) * header.width + pass.x) * 4
      expand(data, offset + row * (length + 1) + 1, pass.width, rgba, outStart, pass.stepX * 4)
    }
    offset += pass.height * (length + 1)
  }
  return { header, rgba }
}
