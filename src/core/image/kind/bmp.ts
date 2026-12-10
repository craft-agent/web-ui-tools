import { ascii, holds, requireLength, viewOf, type ImageSize } from "./bytes"
import { damaged } from "./error"

/** The two letters a BMP file starts with. */
const SIGNATURE = ascii("BM")

/** The offset of the size of the header that follows the file header. */
const HEADER_SIZE_OFFSET = 14

/** The bytes of the header's size field. */
const HEADER_SIZE_BYTES = 4

/** The offset of the width, in every header. */
const WIDTH_OFFSET = 18

/** The offset of the height in the 12-byte header. */
const CORE_HEIGHT_OFFSET = 20

/** The offset of the height in the longer headers. */
const HEIGHT_OFFSET = 22

/** The size of the OS/2 1.x header, whose sides are 16 bits. */
const CORE_HEADER_SIZE = 12

/** The smallest size of a header whose sides are 32 bits. */
const MIN_INFO_HEADER_SIZE = 16

/** The bytes the 12-byte header needs, to the end of its height. */
const CORE_LENGTH = CORE_HEIGHT_OFFSET + 2

/** The bytes a longer header needs, to the end of its height. */
const INFO_LENGTH = HEIGHT_OFFSET + 4

/** Whether the bytes start as a BMP does. */
export function isBmp(bytes: Uint8Array): boolean {
  return holds(bytes, SIGNATURE)
}

/** The size in pixels a BMP's header states; a top-down image's negative height is given as its absolute value. Throws ImageKindError. */
export function readBmpSize(bytes: Uint8Array): ImageSize {
  requireLength(bytes, HEADER_SIZE_OFFSET + HEADER_SIZE_BYTES, "BMP")
  const view = viewOf(bytes)
  const headerSize = view.getUint32(HEADER_SIZE_OFFSET, true)
  let width: number
  let height: number
  if (headerSize === CORE_HEADER_SIZE) {
    requireLength(bytes, CORE_LENGTH, "BMP")
    width = view.getUint16(WIDTH_OFFSET, true)
    height = view.getUint16(CORE_HEIGHT_OFFSET, true)
  } else if (headerSize >= MIN_INFO_HEADER_SIZE) {
    requireLength(bytes, INFO_LENGTH, "BMP")
    width = view.getInt32(WIDTH_OFFSET, true)
    height = Math.abs(view.getInt32(HEIGHT_OFFSET, true))
  } else {
    throw damaged("The size of the BMP's header is not one a BMP has.")
  }
  if (width < 1 || height === 0) throw damaged("The BMP has a width under 1 or a height of 0.")
  return { width, height }
}
