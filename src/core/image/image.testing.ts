import { joinBytes } from "../png/chunks"
import { ImageKindError, readImageKind, type ImageFault, type ImageKind } from "./kind"
import { ascii } from "./kind/bytes"

/** The bytes of a JPEG segment of the marker `marker` with the payload, whose length it states. */
export function jpegSegment(marker: number, payload: Uint8Array = new Uint8Array(0)): Uint8Array {
  const head = Uint8Array.of(0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff)
  return joinBytes([head, payload])
}

/** The bytes of a start of frame of the marker `marker` that states the size. */
export function jpegFrame(marker: number, width: number, height: number): Uint8Array {
  const payload = Uint8Array.of(8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0)
  return jpegSegment(marker, payload)
}

/** A JPEG made of the start of image and the pieces. */
export function jpegOf(...pieces: Uint8Array[]): Uint8Array {
  return joinBytes([Uint8Array.of(0xff, 0xd8), ...pieces])
}

/** A little-endian number of `length` bytes. */
export function littleEndian(value: number, length: number): number[] {
  return Array.from({ length }, (_, index) => Math.floor(value / 256 ** index) % 256)
}

/** A WebP file whose first chunk is `name` with `payload`. */
export function webpOf(name: string, payload: number[]): Uint8Array {
  const body = [...ascii("WEBP"), ...ascii(name), ...littleEndian(payload.length, 4), ...payload]
  return Uint8Array.of(...ascii("RIFF"), ...littleEndian(body.length, 4), ...body)
}

/** A WebP file with a lossy frame of the given 16-bit side words. */
export function lossyWebp(widthWord: number, heightWord: number): Uint8Array {
  return webpOf("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, ...littleEndian(widthWord, 2), ...littleEndian(heightWord, 2)])
}

/** A WebP file with a lossless header of the given sizes. */
export function losslessWebp(width: number, height: number): Uint8Array {
  const sizes = width - 1 + (height - 1) * 2 ** 14
  return webpOf("VP8L", [0x2f, ...littleEndian(sizes, 4)])
}

/** A WebP file with an extended header of the given canvas. */
export function extendedWebp(width: number, height: number): Uint8Array {
  return webpOf("VP8X", [0, 0, 0, 0, ...littleEndian(width - 1, 3), ...littleEndian(height - 1, 3)])
}

/** A BMP file whose header is `headerSize` bytes and whose sides are the 16-bit or 32-bit `width` and `height`. */
export function bmpOf(headerSize: number, width: number, height: number): Uint8Array {
  const sides =
    headerSize === 12
      ? [...littleEndian(width, 2), ...littleEndian(height, 2)]
      : [...littleEndian(width >>> 0, 4), ...littleEndian(height >>> 0, 4)]
  const header = [...littleEndian(headerSize, 4), ...sides]
  const padding = new Array<number>(Math.max(0, headerSize - header.length)).fill(0)
  return Uint8Array.of(0x42, 0x4d, ...new Array<number>(12).fill(0), ...header, ...padding)
}

/** One entry of an icon directory: its two side bytes, its reserved byte and where its image's bytes are. */
export interface IcoEntry {
  readonly width: number
  readonly height: number
  readonly reserved?: number
  readonly size?: number
  readonly position?: number
}

/** An ICO whose directory holds `entries`; each image's bytes are `size` long and follow the directory in order, unless an entry says otherwise. */
export function icoOf(
  entries: readonly IcoEntry[],
  options: { readonly count?: number; readonly fileLength?: number } = {},
): Uint8Array {
  const directoryEnd = 6 + entries.length * 16
  let next = directoryEnd
  const directory = entries.flatMap((entry) => {
    const size = entry.size ?? 4
    const position = entry.position ?? next
    next += size
    return [
      entry.width,
      entry.height,
      0,
      entry.reserved ?? 0,
      ...littleEndian(1, 2),
      ...littleEndian(32, 2),
      ...littleEndian(size, 4),
      ...littleEndian(position, 4),
    ]
  })
  const bytes = [0, 0, 1, 0, ...littleEndian(options.count ?? entries.length, 2), ...directory]
  const total = options.fileLength ?? next
  return Uint8Array.of(...bytes, ...new Array<number>(Math.max(0, total - bytes.length)).fill(7))
}

/** The kind of the bytes, or the fault of the error `readImageKind` throws for them. */
export function kindOrFault(bytes: Uint8Array): ImageKind | ImageFault {
  try {
    return readImageKind(bytes)
  } catch (error) {
    if (error instanceof ImageKindError) return error.fault
    throw error
  }
}
