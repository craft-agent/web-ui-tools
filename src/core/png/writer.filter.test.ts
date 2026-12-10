import { describe, expect, test } from "bun:test"
import { decodePng } from "./decode"
import { inflatedData } from "./png.built.testing"
import { FILTER } from "./unfilter"
import { rgbaOf, writeInBands } from "./writer.testing"
import { encodePng } from "./writer"

/** A row of `count` RGB pixels, each made of the given three bytes. */
function pixels(count: number, make: (index: number) => number[]): number[] {
  return Array.from({ length: count }, (_, index) => make(index)).flat()
}

/** The filter byte of each row of the image data that a writer made of `rows`, a row of 8 RGB pixels each. */
async function chosen(...rows: number[][]): Promise<number[]> {
  const size = { width: 8, height: rows.length, channels: 3 } as const
  const bytes = await encodePng({ ...size, data: Uint8Array.from(rows.flat()) })
  const data = inflatedData(bytes)
  return rows.map((_, row) => data[row * (1 + 8 * 3)]!)
}

/** A row of 8 RGB pixels whose bytes vary unevenly, so the row above it is the best guess for the row below. */
const ROUGH_ROW = pixels(8, (index) => [
  100 + ((index * 37) % 100),
  120 + ((index * 53) % 90),
  150 + ((index * 19) % 60),
])

describe("the filter of a row", () => {
  test("is None for a row of small values of either sign", async () => {
    const row = pixels(8, (index) => (index % 2 === 0 ? [1, 1, 1] : [255, 255, 255]))
    expect(await chosen(row)).toEqual([FILTER.none])
  })

  test("is None for a row of zeros, where the three filters tie", async () => {
    expect(await chosen(pixels(8, () => [0, 0, 0]))).toEqual([FILTER.none])
  })

  test("is Sub for a row that climbs by one a pixel", async () => {
    expect(await chosen(pixels(8, (index) => [100 + index, 100 + index, 100 + index]))).toEqual([FILTER.sub])
  })

  test("is Up for a row that is the row above plus one", async () => {
    const below = ROUGH_ROW.map((byte) => byte + 1)
    expect((await chosen(ROUGH_ROW, below))[1]).toBe(FILTER.up)
  })

  test("is Up for a row whose row above came in an earlier band", async () => {
    const data = Uint8Array.from([...ROUGH_ROW, ...ROUGH_ROW.map((byte) => byte + 1)])
    const bytes = await writeInBands({ width: 8, height: 2, channels: 3 }, data, 1)
    expect(inflatedData(bytes)[1 + 8 * 3]).toBe(FILTER.up)
  })

  test("steps over a whole pixel of four bytes for Sub in an image with alpha", async () => {
    const size = { width: 8, height: 1, channels: 4 } as const
    const data = Uint8Array.from(Array.from({ length: 8 }, (_, index) => Array(4).fill(100 + index)).flat())
    const filtered = inflatedData(await encodePng({ ...size, data }))
    expect(filtered[0]).toBe(FILTER.sub)
    expect([...filtered.subarray(1 + 4)]).toEqual(Array(28).fill(1))
    expect(decodePng(await encodePng({ ...size, data })).rgba).toEqual(rgbaOf(data, 4))
  })
})
