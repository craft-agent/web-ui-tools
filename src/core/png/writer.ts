import { once } from "node:events"
import { createDeflate } from "node:zlib"
import { SIGNATURE, encodeChunk, joinBytes } from "./chunks"
import { filterRow } from "./filter"
import { HEADER_LENGTH, MAX_SIDE } from "./header"

/** The zlib level the writer compresses at unless a call gives one. */
const DEFAULT_LEVEL = 6

/** The bytes of the largest `IDAT` chunk the writer makes. */
const IDAT_SIZE = 65_536

/** A writer of a PNG that takes the image in bands of rows, so a tall image is never held whole. */
export interface PngWriter {
  /** Adds whole rows, top to bottom: `rows.length` is a multiple of `width * channels`. */
  write(rows: Uint8Array): Promise<void>
  /** Ends the image; rejects when the rows written are not exactly `height`. */
  end(): Promise<void>
}

/** The size of an 8-bit image the writer takes: its sides and the samples of a pixel, 3 for RGB and 4 for RGBA. */
export interface PngSize {
  readonly width: number
  readonly height: number
  readonly channels: 3 | 4
}

/** The data of the `IHDR` chunk of an 8-bit image that is not interlaced. */
function headerData({ width, height, channels }: PngSize): Uint8Array {
  const data = new Uint8Array(HEADER_LENGTH)
  const view = new DataView(data.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  data[8] = 8
  data[9] = channels === 3 ? 2 : 6
  return data
}

/** Refuses a size or a level the writer cannot take, with a RangeError. */
function checkArguments(size: PngSize, level: number): void {
  for (const side of [size.width, size.height]) {
    if (!Number.isInteger(side) || side < 1 || side > MAX_SIDE) {
      throw new RangeError("The width and the height must be whole numbers from 1 to 2147483647.")
    }
  }
  if (size.channels !== 3 && size.channels !== 4) throw new RangeError("The channels must be 3 or 4.")
  if (!Number.isInteger(level) || level < 0 || level > 9)
    throw new RangeError("The level must be a whole number from 0 to 9.")
}

/** A writer of an 8-bit truecolor PNG (`channels` 3) or truecolor with alpha (4), which hands the file's bytes to `sink` in order. */
export function createPngWriter(
  size: PngSize,
  sink: (bytes: Uint8Array) => Promise<void>,
  options: { readonly level?: number } = {},
): PngWriter {
  const level = options.level ?? DEFAULT_LEVEL
  checkArguments(size, level)
  const rowBytes = size.width * size.channels
  const deflate = createDeflate({ level, chunkSize: IDAT_SIZE })
  let above = new Uint8Array(rowBytes)
  let rowsWritten = 0
  let ended = false
  let failure: Error | undefined

  const fail = (error: Error): void => {
    failure ??= error
    deflate.destroy(error)
  }
  deflate.on("error", (error) => {
    failure ??= error
  })
  const sent = (async () => {
    await sink(Uint8Array.from([...SIGNATURE, ...encodeChunk("IHDR", headerData(size))]))
    for await (const piece of deflate) await sink(encodeChunk("IDAT", piece))
    await sink(encodeChunk("IEND", new Uint8Array(0)))
  })().catch(fail)

  return {
    async write(rows) {
      if (failure !== undefined) throw failure
      if (ended) throw new Error("The image has ended.")
      if (rows.length % rowBytes !== 0) throw new RangeError("The bytes are not a whole number of rows.")
      const count = rows.length / rowBytes
      if (rowsWritten + count > size.height) throw new RangeError("The rows go past the height of the image.")
      if (count === 0) return
      rowsWritten += count
      const filtered = new Uint8Array(count * (rowBytes + 1))
      for (let row = 0; row < count; row++) {
        const current = rows.subarray(row * rowBytes, (row + 1) * rowBytes)
        const previous = row === 0 ? above : rows.subarray((row - 1) * rowBytes, row * rowBytes)
        filterRow(current, previous, size.channels, filtered, row * (rowBytes + 1))
      }
      above = new Uint8Array(rows.subarray(rows.length - rowBytes))
      if (!deflate.write(filtered)) await once(deflate, "drain")
      if (failure !== undefined) throw failure
    },

    async end() {
      if (ended) throw new Error("The image has ended.")
      ended = true
      if (failure === undefined) {
        if (rowsWritten === size.height) deflate.end()
        else fail(new RangeError(`The image has ${rowsWritten} of its ${size.height} rows.`))
      }
      await sent
      if (failure !== undefined) throw failure
    },
  }
}

/** A whole small image as PNG bytes, through the writer. */
export async function encodePng(image: PngSize & { readonly data: Uint8Array }): Promise<Uint8Array> {
  const pieces: Uint8Array[] = []
  const writer = createPngWriter(image, async (bytes) => {
    pieces.push(bytes)
  })
  await writer.write(image.data)
  await writer.end()
  return joinBytes(pieces)
}
