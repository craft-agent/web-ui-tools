import { crc32, deflateSync, inflateSync } from "node:zlib"
import { SIGNATURE, encodeChunk } from "./chunks"

/** The `IEND` chunk. */
export const END = encodeChunk("IEND", new Uint8Array(0))

/** What the `IHDR` chunk of a file built by hand says; the methods are 0 unless a test sets them. */
export interface Layout {
  readonly width: number
  readonly height: number
  readonly bitDepth: number
  readonly colorType: number
  readonly interlace?: number
  readonly compression?: number
  readonly filter?: number
}

/** The `IHDR` chunk of a layout. */
export function headerChunk(layout: Layout): Uint8Array {
  const data = new Uint8Array(13)
  const view = new DataView(data.buffer)
  view.setUint32(0, layout.width)
  view.setUint32(4, layout.height)
  data.set([layout.bitDepth, layout.colorType, layout.compression ?? 0, layout.filter ?? 0, layout.interlace ?? 0], 8)
  return encodeChunk("IHDR", data)
}

/** A file of the chunks, after the signature. */
export function file(...chunks: readonly Uint8Array[]): Uint8Array {
  return Uint8Array.from([...SIGNATURE, ...chunks.flatMap((chunk) => [...chunk])])
}

/** `IDAT` chunks that hold `raw` deflated, each with at most `size` bytes of the zlib stream. */
export function dataChunks(raw: Uint8Array, size = Infinity): Uint8Array[] {
  const stream = deflateSync(raw)
  const chunks: Uint8Array[] = []
  for (let offset = 0; offset < stream.length; offset += size) {
    chunks.push(encodeChunk("IDAT", stream.subarray(offset, offset + size)))
  }
  return chunks
}

/** A chunk of a file found by walking it: its type, its data and whether its checksum holds. */
interface WalkedChunk {
  readonly type: string
  readonly data: Uint8Array
  readonly checksumHolds: boolean
}

/** The chunks of a file, found without the reader, up to its end. */
export function walkChunks(bytes: Uint8Array): WalkedChunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: WalkedChunk[] = []
  for (let offset = SIGNATURE.length; offset < bytes.length;) {
    const length = view.getUint32(offset)
    const typed = bytes.subarray(offset + 4, offset + 8 + length)
    chunks.push({
      type: String.fromCharCode(...typed.subarray(0, 4)),
      data: typed.subarray(4),
      checksumHolds: crc32(typed) === view.getUint32(offset + 8 + length),
    })
    offset += 12 + length
  }
  return chunks
}

/** The image data of a file: its `IDAT` chunks joined and inflated. */
export function inflatedData(bytes: Uint8Array): Uint8Array {
  const joined = Uint8Array.from(
    walkChunks(bytes)
      .filter((chunk) => chunk.type === "IDAT")
      .flatMap((chunk) => [...chunk.data]),
  )
  return inflateSync(joined)
}

/** The Adam7 pass (1 to 7) each pixel of an 8 by 8 tile belongs to, as the specification draws it. */
const PASS_OF_TILE = [
  [1, 6, 4, 6, 2, 6, 4, 6],
  [7, 7, 7, 7, 7, 7, 7, 7],
  [5, 6, 5, 6, 5, 6, 5, 6],
  [7, 7, 7, 7, 7, 7, 7, 7],
  [3, 6, 4, 6, 3, 6, 4, 6],
  [7, 7, 7, 7, 7, 7, 7, 7],
  [5, 6, 5, 6, 5, 6, 5, 6],
  [7, 7, 7, 7, 7, 7, 7, 7],
] as const

/** The Paeth predictor of the specification. */
function paeth(left: number, up: number, upLeft: number): number {
  const base = left + up - upLeft
  const distances = [Math.abs(base - left), Math.abs(base - up), Math.abs(base - upLeft)]
  const nearest = distances.indexOf(Math.min(...distances))
  return [left, up, upLeft][nearest]!
}

/** A row's bytes with the filter of `type` applied, after the filter byte, as the specification defines the filters. */
function filtered(type: number, row: readonly number[], above: readonly number[], step: number): number[] {
  const out = row.map((byte, index) => {
    const left = index >= step ? row[index - step]! : 0
    const up = above[index]!
    const upLeft = index >= step ? above[index - step]! : 0
    const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][type]!
    return (byte - predicted) & 0xff
  })
  return [type, ...out]
}

/** The samples of one row, packed as the file stores them: `bitDepth` bits each, high bits first, the last byte padded. */
function packed(samples: readonly number[], bitDepth: number): number[] {
  if (bitDepth === 16) return samples.flatMap((sample) => [sample >> 8, sample & 0xff])
  const bytes = new Array<number>(Math.ceil((samples.length * bitDepth) / 8)).fill(0)
  samples.forEach((sample, index) => {
    const bit = index * bitDepth
    bytes[bit >> 3]! |= sample << (8 - bitDepth - (bit & 7))
  })
  return bytes
}

/** An image whose data a test builds by hand. */
export interface ImageSpec {
  readonly width: number
  readonly height: number
  readonly bitDepth: number
  readonly channels: number
  readonly interlaced?: boolean
  /** The sample of a channel of the pixel at `x`, `y`. */
  readonly sample: (x: number, y: number, channel: number) => number
  /** The filter type of the `row`th row of the data, counting rows across passes; 0 when left out. */
  readonly filter?: (row: number) => number
}

/** The image data of a spec before it is deflated: each row's filter byte and its filtered samples, pass by pass. */
export function imageData(spec: ImageSpec): Uint8Array {
  const { width, height, bitDepth, channels } = spec
  const step = Math.max(1, (channels * bitDepth) / 8)
  const passes = spec.interlaced ? [1, 2, 3, 4, 5, 6, 7] : [0]
  const data: number[] = []
  let count = 0
  for (const pass of passes) {
    let above: number[] | undefined
    for (let y = 0; y < height; y++) {
      const xs = Array.from({ length: width }, (_, x) => x).filter(
        (x) => !spec.interlaced || PASS_OF_TILE[y % 8]![x % 8] === pass,
      )
      if (xs.length === 0) continue
      const samples = xs.flatMap((x) => Array.from({ length: channels }, (_, channel) => spec.sample(x, y, channel)))
      const row = packed(samples, bitDepth)
      data.push(...filtered(spec.filter?.(count++) ?? 0, row, above ?? row.map(() => 0), Math.ceil(step)))
      above = row
    }
  }
  return Uint8Array.from(data)
}
