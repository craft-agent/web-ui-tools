import { holds, viewOf, type ImageSize } from "./bytes"
import { damaged } from "./error"

/** The three bytes every JPEG file starts with: the start of the image and the marker of the first segment. */
const SIGNATURE = Uint8Array.of(0xff, 0xd8, 0xff)

/** The byte that starts every marker, and that may repeat before one as fill. */
const MARKER_PREFIX = 0xff

/** The offset of the first marker, after the start-of-image marker. */
const FIRST_MARKER = 2

/** The marker that ends the image. */
const END_OF_IMAGE = 0xd9

/** The marker that starts the entropy-coded data, after which no frame header comes. */
const START_OF_SCAN = 0xda

/** The marker of a segment that has no length. */
const TEM = 0x01

/** The first of the markers `D0` to `D7`, which have no length either. */
const RESTART_FIRST = 0xd0

/** The last of the markers `D0` to `D7`. */
const RESTART_LAST = 0xd7

/** The markers `C0` to `CF` that are no start of frame: the Huffman table, the reserved one and the arithmetic conditioning. */
const NOT_FRAMES: readonly number[] = [0xc4, 0xc8, 0xcc]

/** The first marker of the range that holds the starts of frame. */
const FRAME_FIRST = 0xc0

/** The last marker of the range that holds the starts of frame. */
const FRAME_LAST = 0xcf

/** The bytes a segment's length takes, which it counts itself. */
const LENGTH_BYTES = 2

/** The bytes of a frame header's payload before the height: the precision. */
const PRECISION_BYTES = 1

/** The bytes of the height, and of the width after it. */
const SIDE_BYTES = 2

/** The bytes of a frame header's payload that the size needs: the precision, the height and the width. */
const FRAME_PAYLOAD = PRECISION_BYTES + 2 * SIDE_BYTES

/** Whether the bytes start as a JPEG does. */
export function isJpeg(bytes: Uint8Array): boolean {
  return holds(bytes, SIGNATURE)
}

/** Whether the marker starts a frame, whose header states the size. */
function isFrame(marker: number): boolean {
  return marker >= FRAME_FIRST && marker <= FRAME_LAST && !NOT_FRAMES.includes(marker)
}

/** Whether the marker's segment is only the marker, with no length. */
function isBare(marker: number): boolean {
  return marker === TEM || (marker >= RESTART_FIRST && marker <= RESTART_LAST)
}

/** The size in pixels a JPEG's first frame header states, found by skipping the segments before it by their lengths. Throws ImageKindError. */
export function readJpegSize(bytes: Uint8Array): ImageSize {
  const view = viewOf(bytes)
  let offset = FIRST_MARKER
  for (;;) {
    if (offset >= bytes.length) throw damaged("The JPEG ends before a frame header.")
    if (bytes[offset] !== MARKER_PREFIX) throw damaged("A JPEG segment does not start with a marker.")
    while (offset < bytes.length && bytes[offset] === MARKER_PREFIX) offset++
    if (offset >= bytes.length) throw damaged("The JPEG ends before a frame header.")
    const marker = bytes[offset]!
    offset++
    if (marker === END_OF_IMAGE || marker === START_OF_SCAN) {
      throw damaged("The JPEG has no frame header before its image data.")
    }
    if (isBare(marker)) continue
    if (offset + LENGTH_BYTES > bytes.length) throw damaged("The JPEG ends inside a segment's length.")
    const length = view.getUint16(offset)
    if (length < LENGTH_BYTES) throw damaged("A JPEG segment states a length under 2.")
    if (isFrame(marker)) {
      if (length < LENGTH_BYTES + FRAME_PAYLOAD) throw damaged("The JPEG frame header is too short.")
      if (offset + LENGTH_BYTES + FRAME_PAYLOAD > bytes.length) throw damaged("The JPEG ends inside its frame header.")
      const payload = offset + LENGTH_BYTES
      const height = view.getUint16(payload + PRECISION_BYTES)
      const width = view.getUint16(payload + PRECISION_BYTES + SIDE_BYTES)
      if (width === 0 || height === 0) throw damaged("The JPEG has a width or a height of 0.")
      return { width, height }
    }
    offset += length
  }
}
