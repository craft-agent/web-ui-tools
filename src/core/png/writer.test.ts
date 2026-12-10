import { describe, expect, test } from "bun:test"
import { crc32 } from "node:zlib"
import { setTimeout as sleep } from "node:timers/promises"
import { decodePng } from "./decode"
import { SIGNATURE } from "./chunks"
import { inflatedData, walkChunks } from "./png.built.testing"
import { noiseOf, pictureOf, rgbaOf, writeInBands } from "./writer.testing"
import { createPngWriter, encodePng, type PngSize } from "./writer"

const SIZES = [
  { width: 1, height: 1 },
  { width: 1, height: 50 },
  { width: 50, height: 1 },
  { width: 37, height: 300 },
]

describe("a round trip through the reader", () => {
  for (const channels of [3, 4] as const) {
    for (const { width, height } of SIZES) {
      for (const band of [1, 7, height]) {
        test(`${width} by ${height} with ${channels} channels in bands of ${band}`, async () => {
          const size = { width, height, channels }
          const data = pictureOf(size)
          const image = decodePng(await writeInBands(size, data, band))
          expect(image.header).toEqual({
            width,
            height,
            bitDepth: 8,
            colorType: channels === 3 ? 2 : 6,
            interlaced: false,
          })
          expect(image.rgba).toEqual(rgbaOf(data, channels))
        })
      }
    }
  }

  test("a whole small image through encodePng", async () => {
    const size = { width: 5, height: 4, channels: 4 } as const
    const data = pictureOf(size)
    expect(decodePng(await encodePng({ ...size, data })).rgba).toEqual(data)
  })

  test("the filtered rows do not depend on how the rows are split into bands", async () => {
    const size = { width: 37, height: 300, channels: 3 } as const
    const data = pictureOf(size)
    const whole = inflatedData(await writeInBands(size, data, 300))
    expect(inflatedData(await writeInBands(size, data, 1))).toEqual(whole)
    expect(inflatedData(await writeInBands(size, data, 7))).toEqual(whole)
  })

  test("the same bands of the same image give the same bytes", async () => {
    const size = { width: 37, height: 300, channels: 3 } as const
    const data = pictureOf(size)
    expect(await writeInBands(size, data, 7)).toEqual(await writeInBands(size, data, 7))
  })

  test("a zlib level of 0 stores and 9 compresses, and both read back", async () => {
    const size = { width: 64, height: 64, channels: 3 } as const
    const data = pictureOf(size)
    const stored = await writeInBands(size, data, 64, { level: 0 })
    const squeezed = await writeInBands(size, data, 64, { level: 9 })
    expect(stored.length).toBeGreaterThan(squeezed.length)
    expect(decodePng(stored).rgba).toEqual(rgbaOf(data, 3))
    expect(decodePng(squeezed).rgba).toEqual(rgbaOf(data, 3))
  })
})

describe("the file", () => {
  const size = { width: 300, height: 300, channels: 3 } as const

  test("is a signature, IHDR, IDAT chunks, then IEND, each with its checksum", async () => {
    const bytes = await writeInBands(size, pictureOf(size), 64)
    expect(bytes.subarray(0, 8)).toEqual(SIGNATURE)
    const chunks = walkChunks(bytes)
    expect(chunks.map((chunk) => chunk.type)).toEqual(["IHDR", ...chunks.slice(1, -1).map(() => "IDAT"), "IEND"])
    expect(chunks.every((chunk) => chunk.checksumHolds)).toBe(true)
    expect(chunks.at(-1)!.data.length).toBe(0)
    expect([...chunks[0]!.data]).toEqual([0, 0, 1, 44, 0, 0, 1, 44, 8, 2, 0, 0, 0])
    const total = chunks.reduce((sum, chunk) => sum + 12 + chunk.data.length, 8)
    expect(total).toBe(bytes.length)
  })

  test("holds one zlib stream of the exact length in several IDAT chunks", async () => {
    const bytes = await writeInBands(size, pictureOf(size), 64)
    const idats = walkChunks(bytes).filter((chunk) => chunk.type === "IDAT")
    expect(idats.length).toBeGreaterThan(1)
    expect(Math.max(...idats.map((chunk) => chunk.data.length))).toBeLessThanOrEqual(65_536)
    expect(inflatedData(bytes).length).toBe(size.height * (1 + size.width * size.channels))
  })

  test("has the checksums crc32 gives, over the type and the data", async () => {
    const bytes = await writeInBands({ width: 2, height: 2, channels: 4 }, new Uint8Array(16), 2)
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    expect(view.getUint32(8 + 8 + 13)).toBe(crc32(bytes.subarray(12, 8 + 8 + 13)))
  })
})

describe("misuse", () => {
  const size: PngSize = { width: 3, height: 2, channels: 3 }
  const sink = async (): Promise<void> => {}

  test("a size or a level that cannot be written is refused when the writer is made", () => {
    for (const bad of [
      { width: 0 },
      { height: 0 },
      { width: 1.5 },
      { height: -1 },
      { width: 2 ** 31 },
      { channels: 2 },
    ]) {
      expect(() => createPngWriter({ ...size, ...bad } as PngSize, sink)).toThrow(RangeError)
    }
    expect(() => createPngWriter(size, sink, { level: 10 })).toThrow(RangeError)
    expect(() => createPngWriter(size, sink, { level: 1.5 })).toThrow(RangeError)
  })

  test("bytes that are not whole rows, and rows past the height, are rejected", async () => {
    const writer = createPngWriter(size, sink)
    await expect(writer.write(new Uint8Array(10))).rejects.toBeInstanceOf(RangeError)
    await expect(writer.write(new Uint8Array(3 * 3 * 3))).rejects.toBeInstanceOf(RangeError)
    await writer.write(new Uint8Array(9))
    await expect(writer.write(new Uint8Array(18))).rejects.toBeInstanceOf(RangeError)
    await writer.write(new Uint8Array(9))
    await writer.end()
  })

  test("ending with rows missing rejects, and so does anything after the end", async () => {
    const writer = createPngWriter(size, sink)
    await writer.write(new Uint8Array(9))
    await expect(writer.end()).rejects.toBeInstanceOf(RangeError)
    await expect(writer.write(new Uint8Array(9))).rejects.toBeDefined()
    await expect(writer.end()).rejects.toBeDefined()
  })

  test("writing after a good end rejects", async () => {
    const writer = createPngWriter({ width: 1, height: 1, channels: 3 }, sink)
    await writer.write(new Uint8Array(3))
    await writer.end()
    await expect(writer.write(new Uint8Array(3))).rejects.toBeDefined()
    await expect(writer.end()).rejects.toBeDefined()
  })

  test("an image whose data is not its size is rejected by encodePng", async () => {
    await expect(encodePng({ ...size, data: new Uint8Array(17) })).rejects.toBeInstanceOf(RangeError)
    await expect(encodePng({ ...size, data: new Uint8Array(9) })).rejects.toBeInstanceOf(RangeError)
  })

  test("a sink that fails fails the end with its error", async () => {
    const failing = createPngWriter(size, async () => {
      throw new Error("The sink failed.")
    })
    await failing.write(new Uint8Array(18))
    await expect(failing.end()).rejects.toThrow("The sink failed.")
  })
})

describe("memory", () => {
  test("a sink that holds back stops the writer from taking more rows than a few bands", async () => {
    const size = { width: 256, height: 2048, channels: 3 } as const
    const data = noiseOf(size.width * size.height * size.channels)
    const rowBytes = size.width * size.channels
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const pieces: Uint8Array[] = []
    const writer = createPngWriter(size, async (bytes) => {
      if (pieces.length > 0) await gate
      pieces.push(bytes)
    })
    let accepted = 0
    const filling = (async () => {
      for (let row = 0; row < size.height; row += 16) {
        await writer.write(data.subarray(row * rowBytes, (row + 16) * rowBytes))
        accepted++
      }
    })()
    await sleep(200)
    expect(accepted).toBeLessThan(16)
    release()
    await filling
    await writer.end()
    const bytes = Uint8Array.from(pieces.flatMap((piece) => [...piece]))
    expect(decodePng(bytes).rgba).toEqual(rgbaOf(data, 3))
  })
})
