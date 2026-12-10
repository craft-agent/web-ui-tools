import { ascii, holds, requireLength, viewOf, type ImageSize } from "./bytes"
import { damaged } from "./error"

/** The four letters a RIFF file starts with. */
const RIFF = ascii("RIFF")

/** The offset of the form's name, after the RIFF size. */
const FORM_OFFSET = 8

/** The form's name of a WebP file. */
const WEBP = ascii("WEBP")

/** The offset of the first chunk's name. */
const CHUNK_OFFSET = 12

/** The length of a chunk's name. */
const NAME_LENGTH = 4

/** The first chunk of a file that holds a lossy image. */
const LOSSY = ascii("VP8 ")

/** The first chunk of a file that holds a lossless image. */
const LOSSLESS = ascii("VP8L")

/** The first chunk of a file that holds an extended image, with the canvas's size. */
const EXTENDED = ascii("VP8X")

/** The offset of a lossy frame's start code, which is three bytes. */
const LOSSY_CODE_OFFSET = 23

/** The start code of a lossy frame. */
const LOSSY_CODE = Uint8Array.of(0x9d, 0x01, 0x2a)

/** The offset of a lossy frame's width, which is 16 bits whose high two are a scale; its height follows. */
const LOSSY_WIDTH_OFFSET = 26

/** The offset of a lossy frame's height. */
const LOSSY_HEIGHT_OFFSET = 28

/** The mask that leaves the 14 bits of a lossy frame's side. */
const LOSSY_SIDE_MASK = 0x3fff

/** The bytes a lossy header needs, to the end of the height. */
const LOSSY_LENGTH = LOSSY_HEIGHT_OFFSET + 2

/** The offset of a lossless image's signature byte. */
const LOSSLESS_CODE_OFFSET = 20

/** The signature byte of a lossless image. */
const LOSSLESS_CODE = 0x2f

/** The offset of the 32 bits that hold a lossless image's sizes. */
const LOSSLESS_SIZE_OFFSET = 21

/** The bytes a lossless header needs, to the end of the sizes. */
const LOSSLESS_LENGTH = LOSSLESS_SIZE_OFFSET + 4

/** The mask that leaves the 14 bits of a lossless image's side, each stored less 1. */
const LOSSLESS_SIDE_MASK = 0x3fff

/** The shift from a lossless image's width to its height in the 32 bits. */
const LOSSLESS_HEIGHT_SHIFT = 14

/** The offset of an extended image's canvas width, which is 24 bits less 1; its height follows. */
const EXTENDED_WIDTH_OFFSET = 24

/** The offset of an extended image's canvas height. */
const EXTENDED_HEIGHT_OFFSET = 27

/** The bytes an extended header needs, to the end of the canvas height. */
const EXTENDED_LENGTH = EXTENDED_HEIGHT_OFFSET + 3

/** Whether the bytes start as a WebP file does. */
export function isWebp(bytes: Uint8Array): boolean {
  return holds(bytes, RIFF) && holds(bytes, WEBP, FORM_OFFSET)
}

/** The 24-bit little-endian number at `offset`. */
function uint24(view: DataView, offset: number): number {
  return view.getUint16(offset, true) + view.getUint8(offset + 2) * 0x10000
}

/** The size of a lossy image, from its frame header. */
function lossySize(bytes: Uint8Array, view: DataView): ImageSize {
  requireLength(bytes, LOSSY_LENGTH, "WebP")
  if (!holds(bytes, LOSSY_CODE, LOSSY_CODE_OFFSET)) throw damaged("The WebP lossy frame lacks its start code.")
  const width = view.getUint16(LOSSY_WIDTH_OFFSET, true) & LOSSY_SIDE_MASK
  const height = view.getUint16(LOSSY_HEIGHT_OFFSET, true) & LOSSY_SIDE_MASK
  if (width === 0 || height === 0) throw damaged("The WebP has a width or a height of 0.")
  return { width, height }
}

/** The size of a lossless image, from its header. */
function losslessSize(bytes: Uint8Array, view: DataView): ImageSize {
  requireLength(bytes, LOSSLESS_LENGTH, "WebP")
  if (bytes[LOSSLESS_CODE_OFFSET] !== LOSSLESS_CODE) throw damaged("The WebP lossless header lacks its signature byte.")
  const sizes = view.getUint32(LOSSLESS_SIZE_OFFSET, true)
  return {
    width: (sizes & LOSSLESS_SIDE_MASK) + 1,
    height: ((sizes >>> LOSSLESS_HEIGHT_SHIFT) & LOSSLESS_SIDE_MASK) + 1,
  }
}

/** The size of an extended image's canvas. */
function extendedSize(bytes: Uint8Array, view: DataView): ImageSize {
  requireLength(bytes, EXTENDED_LENGTH, "WebP")
  return { width: uint24(view, EXTENDED_WIDTH_OFFSET) + 1, height: uint24(view, EXTENDED_HEIGHT_OFFSET) + 1 }
}

/** The size in pixels a WebP's first chunk states. Throws ImageKindError. */
export function readWebpSize(bytes: Uint8Array): ImageSize {
  requireLength(bytes, CHUNK_OFFSET + NAME_LENGTH, "WebP")
  const view = viewOf(bytes)
  if (holds(bytes, LOSSY, CHUNK_OFFSET)) return lossySize(bytes, view)
  if (holds(bytes, LOSSLESS, CHUNK_OFFSET)) return losslessSize(bytes, view)
  if (holds(bytes, EXTENDED, CHUNK_OFFSET)) return extendedSize(bytes, view)
  throw damaged("The first chunk of the WebP is not one that states a size.")
}
