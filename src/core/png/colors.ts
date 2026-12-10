import { damaged } from "./error"
import type { PngHeader } from "./header"
import type { PngParts } from "./parts"

/** The colors a file names outside its pixels. */
export interface Colors {
  /** The red, green, blue and alpha of each palette entry, four bytes apiece; empty unless the colors are indexed. */
  readonly palette: Uint8Array
  /** The color key, a sample per channel as stored, or `undefined` when the file has none. */
  readonly key: readonly number[] | undefined
}

/** The bytes of a palette entry in the `PLTE` chunk. */
const ENTRY_BYTES = 3

/** The bytes a color key takes per channel in the `tRNS` chunk. */
const KEY_BYTES = 2

/** The palette of an image with indexed colors, as four bytes per entry; its alpha comes from `tRNS`. */
function readPalette(header: PngHeader, parts: PngParts): Uint8Array {
  const stored = parts.palette
  if (stored === undefined) throw damaged("The image has no PLTE chunk.")
  const entries = stored.length / ENTRY_BYTES
  if (!Number.isInteger(entries) || entries === 0) throw damaged("The PLTE chunk is empty or not whole entries.")
  if (entries > 2 ** header.bitDepth) throw damaged("The PLTE chunk has more entries than the bit depth allows.")
  const alphas = parts.transparency
  if (alphas !== undefined && alphas.length > entries) {
    throw damaged("The tRNS chunk has more entries than the palette.")
  }
  const palette = new Uint8Array(entries * 4)
  for (let entry = 0; entry < entries; entry++) {
    palette.set(stored.subarray(entry * ENTRY_BYTES, (entry + 1) * ENTRY_BYTES), entry * 4)
    palette[entry * 4 + 3] = alphas !== undefined && entry < alphas.length ? alphas[entry]! : 255
  }
  return palette
}

/** The color key of a grey or truecolor image: the `tRNS` values, cut to the bit depth where it is below 16. */
function readKey(header: PngHeader, parts: PngParts): readonly number[] | undefined {
  const stored = parts.transparency
  if (stored === undefined) return undefined
  const channels = header.colorType === 0 ? 1 : 3
  if (stored.length !== channels * KEY_BYTES) throw damaged("The tRNS chunk has the wrong length.")
  const view = new DataView(stored.buffer, stored.byteOffset, stored.byteLength)
  const mask = 2 ** header.bitDepth - 1
  return Array.from({ length: channels }, (_, channel) => view.getUint16(channel * KEY_BYTES) & mask)
}

/** The palette and the color key the file's chunks give for its color type; `tRNS` is ignored where alpha is stored. */
export function readColors(header: PngHeader, parts: PngParts): Colors {
  if (header.colorType === 3) return { palette: readPalette(header, parts), key: undefined }
  if (header.colorType === 0 || header.colorType === 2)
    return { palette: new Uint8Array(0), key: readKey(header, parts) }
  return { palette: new Uint8Array(0), key: undefined }
}
