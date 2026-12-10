import { crc32 } from "node:zlib"
import { damaged } from "./error"

/** The eight bytes every PNG file starts with. */
export const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

/** The bytes of a chunk besides its data: the length, the type and the checksum. */
const CHUNK_OVERHEAD = 12

/** The bytes of a chunk before its data: the length and the type. */
const CHUNK_HEAD = 8

/** The largest length the specification lets a chunk state. */
const MAX_CHUNK_LENGTH = 0x7fffffff

/** A chunk of a file: its four-letter type, its data and where the next chunk starts. */
export interface PngChunk {
  readonly type: string
  readonly data: Uint8Array
  readonly end: number
}

/** Whether the bytes start as a PNG does (the eight bytes of the signature). */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= SIGNATURE.length && SIGNATURE.every((byte, index) => bytes[index] === byte)
}

/** Whether `code` is an ASCII letter, the only kind a chunk type holds. */
function isLetter(code: number): boolean {
  return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)
}

/** The chunk that starts at `offset`, with its length and its checksum checked. */
export function readChunk(bytes: Uint8Array, offset: number): PngChunk {
  if (offset + CHUNK_OVERHEAD > bytes.length) throw damaged("The file ends inside a chunk.")
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(offset)
  const dataStart = offset + CHUNK_HEAD
  const end = dataStart + length + 4
  if (length > MAX_CHUNK_LENGTH || end > bytes.length) throw damaged("A chunk runs past the end of the file.")
  const typeBytes = bytes.subarray(offset + 4, dataStart)
  if (!typeBytes.every(isLetter)) throw damaged("A chunk has a type that is not four letters.")
  if (crc32(bytes.subarray(offset + 4, dataStart + length)) !== view.getUint32(end - 4)) {
    throw damaged("A chunk has the wrong checksum.")
  }
  return {
    type: String.fromCharCode(...typeBytes),
    data: bytes.subarray(dataStart, dataStart + length),
    end,
  }
}

/** The chunks after the signature, up to and including `IEND`; anything after `IEND` is left unread. */
export function readChunks(bytes: Uint8Array): PngChunk[] {
  const chunks: PngChunk[] = []
  let offset = SIGNATURE.length
  while (offset < bytes.length) {
    const chunk = readChunk(bytes, offset)
    chunks.push(chunk)
    if (chunk.type === "IEND") return chunks
    offset = chunk.end
  }
  throw damaged("The IEND chunk is missing.")
}

/** The bytes of all the pieces, one after another; a single piece is returned as it is. */
export function joinBytes(pieces: readonly Uint8Array[]): Uint8Array {
  if (pieces.length === 1) return pieces[0]!
  const joined = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0))
  let offset = 0
  for (const piece of pieces) {
    joined.set(piece, offset)
    offset += piece.length
  }
  return joined
}

/** The bytes of a chunk of the given type and data, with its length and its checksum. */
export function encodeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(CHUNK_OVERHEAD + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let index = 0; index < 4; index++) out[4 + index] = type.charCodeAt(index)
  out.set(data, CHUNK_HEAD)
  view.setUint32(CHUNK_HEAD + data.length, crc32(out.subarray(4, CHUNK_HEAD + data.length)))
  return out
}
