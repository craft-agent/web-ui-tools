import { ascii, holds, requireLength, viewOf, type ImageSize } from "./bytes"
import { damaged } from "./error"

/** The two versions' signatures, one of which every GIF file starts with. */
const SIGNATURES = [ascii("GIF87a"), ascii("GIF89a")]

/** The offset of the width, after the signature. */
const WIDTH_OFFSET = 6

/** The offset of the height. */
const HEIGHT_OFFSET = 8

/** The bytes of the header the size needs. */
const HEADER_LENGTH = 10

/** Whether the bytes start as a GIF does. */
export function isGif(bytes: Uint8Array): boolean {
  return SIGNATURES.some((signature) => holds(bytes, signature))
}

/** The size in pixels a GIF's logical screen states. Throws ImageKindError. */
export function readGifSize(bytes: Uint8Array): ImageSize {
  requireLength(bytes, HEADER_LENGTH, "GIF")
  const view = viewOf(bytes)
  const width = view.getUint16(WIDTH_OFFSET, true)
  const height = view.getUint16(HEIGHT_OFFSET, true)
  if (width === 0 || height === 0) throw damaged("The GIF has a width or a height of 0.")
  return { width, height }
}
