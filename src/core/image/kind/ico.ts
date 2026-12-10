import { holds, viewOf, type ImageSize } from "./bytes"
import { notImage } from "./error"

/** The four bytes an icon file starts with: a reserved word of 0 and the type 1, which a cursor file has as 2. */
const SIGNATURE = Uint8Array.of(0x00, 0x00, 0x01, 0x00)

/** The offset of the number of images. */
const COUNT_OFFSET = 4

/** The length of the file's header, which ends with the count. */
const HEADER_LENGTH = 6

/** The length of one entry of the directory. */
const ENTRY_LENGTH = 16

/** The side an entry that states 0 stands for. */
const ZERO_SIDE = 256

/** The offset in an entry of the width, of one byte; the height follows. */
const ENTRY_WIDTH_OFFSET = 0

/** The offset in an entry of the height, of one byte. */
const ENTRY_HEIGHT_OFFSET = 1

/** The offset in an entry of the reserved byte, which is 0. */
const ENTRY_RESERVED_OFFSET = 3

/** The offset in an entry of the size of the image's bytes. */
const ENTRY_SIZE_OFFSET = 8

/** The offset in an entry of the image's offset in the file. */
const ENTRY_POSITION_OFFSET = 12

/** What an icon file's size is: that of its largest image, and how many it holds. */
export interface IcoSize extends ImageSize {
  readonly images: number
}

/** Whether the bytes start as an ICO does, which is only a hint: `readIcoSize` decides. */
export function isIco(bytes: Uint8Array): boolean {
  return holds(bytes, SIGNATURE)
}

/** The side an entry's byte states. */
function sideOf(byte: number): number {
  return byte === 0 ? ZERO_SIDE : byte
}

/** The size and the count of an ICO, which is one only when its whole directory holds. Throws ImageKindError, with the fault `not_image` for a directory that does not. */
export function readIcoSize(bytes: Uint8Array): IcoSize {
  if (bytes.length < HEADER_LENGTH) throw notImage()
  const view = viewOf(bytes)
  const count = view.getUint16(COUNT_OFFSET, true)
  const directoryEnd = HEADER_LENGTH + count * ENTRY_LENGTH
  if (count < 1 || directoryEnd > bytes.length) throw notImage()
  let largest: ImageSize | undefined
  for (let index = 0; index < count; index++) {
    const entry = HEADER_LENGTH + index * ENTRY_LENGTH
    const size = view.getUint32(entry + ENTRY_SIZE_OFFSET, true)
    const position = view.getUint32(entry + ENTRY_POSITION_OFFSET, true)
    if (view.getUint8(entry + ENTRY_RESERVED_OFFSET) !== 0) throw notImage()
    if (size === 0 || position < directoryEnd || position + size > bytes.length) throw notImage()
    const width = sideOf(view.getUint8(entry + ENTRY_WIDTH_OFFSET))
    const height = sideOf(view.getUint8(entry + ENTRY_HEIGHT_OFFSET))
    if (largest === undefined || width * height > largest.width * largest.height) largest = { width, height }
  }
  return { ...largest!, images: count }
}
