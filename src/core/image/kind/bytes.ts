import { damaged } from "./error"

/** The size of an image in pixels. */
export interface ImageSize {
  readonly width: number
  readonly height: number
}

/** The bytes of `text`, which holds ASCII letters only. */
export function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0))
}

/** A view over the bytes, for reads of more than one byte. */
export function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/** Whether the bytes hold `expected` from `offset` on. */
export function holds(bytes: Uint8Array, expected: ArrayLike<number>, offset = 0): boolean {
  if (bytes.length < offset + expected.length) return false
  return Array.from(expected).every((byte, index) => bytes[offset + index] === byte)
}

/** Refuses bytes that stop before the `length` the reader of the `format` needs. */
export function requireLength(bytes: Uint8Array, length: number, format: string): void {
  if (bytes.length < length) throw damaged(`The file ends inside the ${format} header.`)
}
