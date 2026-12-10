import { describe, expect, test } from "bun:test"
import { deflateSync } from "node:zlib"
import { encodeChunk } from "./chunks"
import { decodePng } from "./decode"
import { PngError, type PngFault } from "./error"
import { readPngHeader } from "./header"
import { END, dataChunks, file, headerChunk, imageData, type Layout } from "./png.built.testing"

const LAYOUT: Layout = { width: 2, height: 2, bitDepth: 8, colorType: 2 }
const HEAD = headerChunk(LAYOUT)
const RAW = imageData({ width: 2, height: 2, bitDepth: 8, channels: 3, sample: (x, y, channel) => x + y + channel })
const ROW_BYTES = 7

/** A file that is whole: a 2 by 2 truecolor image. */
function whole(): Uint8Array {
  return file(HEAD, ...dataChunks(RAW), END)
}

/** The same bytes with the one at `index` changed. */
function flipped(bytes: Uint8Array, index: number): Uint8Array {
  const copy = Uint8Array.from(bytes)
  copy[index] = copy[index]! ^ 0xff
  return copy
}

/** A file of an indexed image with the given pixels, as 8-bit indexes, and the given chunks before its data. */
function indexed(pixels: number[], ...before: Uint8Array[]): Uint8Array {
  const spec = { width: pixels.length, height: 1, bitDepth: 8, channels: 1, sample: (x: number) => pixels[x]! }
  const head = headerChunk({ width: pixels.length, height: 1, bitDepth: 8, colorType: 3 })
  return file(head, ...before, ...dataChunks(imageData(spec)), END)
}

/** A file of a 1 by 1 image with these header values, and no data worth the name. */
function laid(layout: Layout): Uint8Array {
  return file(headerChunk(layout), ...dataChunks(Uint8Array.of(0, 0, 0, 0, 0)), END)
}

const PALETTE = encodeChunk("PLTE", Uint8Array.of(1, 2, 3, 4, 5, 6))

/** Each damaged file: what is wrong, how to make it, the fault it gets and a word its message holds. */
const DAMAGED: [string, () => Uint8Array, PngFault, string][] = [
  ["no bytes", () => new Uint8Array(0), "not_png", "not a PNG"],
  ["text", () => new TextEncoder().encode("GIF89a, not a PNG file"), "not_png", "not a PNG"],
  ["a signature with a wrong byte", () => flipped(whole(), 7), "not_png", "not a PNG"],
  ["a signature cut short", () => whole().subarray(0, 7), "not_png", "not a PNG"],
  ["the end inside a chunk's head", () => Uint8Array.from([...file(HEAD), 0, 0, 0]), "damaged", "ends inside"],
  [
    "a chunk that runs past the end of the file",
    () => whole().subarray(0, file(HEAD, ...dataChunks(RAW)).length - 5),
    "damaged",
    "runs past",
  ],
  [
    "a chunk whose length is 4 gigabytes",
    () => Uint8Array.from([...file(HEAD), 0xff, 0xff, 0xff, 0xff, 73, 68, 65, 84, 0, 0, 0, 0]),
    "damaged",
    "runs past",
  ],
  [
    "a checksum that does not match in IDAT",
    () => flipped(whole(), whole().length - 12 - 14 - 1),
    "damaged",
    "checksum",
  ],
  ["a checksum that does not match in IHDR", () => flipped(whole(), 8 + 8 + 2), "damaged", "checksum"],
  [
    "a chunk type that is not letters",
    () => file(HEAD, encodeChunk("ab1d", new Uint8Array(0)), END),
    "damaged",
    "type",
  ],
  ["a first chunk that is not IHDR", () => file(encodeChunk("tEXt", Uint8Array.of(97)), HEAD, END), "damaged", "IHDR"],
  ["an IHDR of 12 bytes", () => file(encodeChunk("IHDR", new Uint8Array(12)), END), "damaged", "IHDR"],
  ["a second IHDR", () => file(HEAD, HEAD, ...dataChunks(RAW), END), "damaged", "IHDR"],
  ["no IDAT", () => file(HEAD, END), "damaged", "IDAT"],
  ["no IEND", () => file(HEAD, ...dataChunks(RAW)), "damaged", "IEND"],
  ["a compression method of 1", () => laid({ ...LAYOUT, compression: 1 }), "damaged", "compression"],
  ["a filter method of 1", () => laid({ ...LAYOUT, filter: 1 }), "damaged", "filter method"],
  ["an interlace method of 2", () => laid({ ...LAYOUT, interlace: 2 }), "damaged", "interlace"],
  ["a width of 0", () => laid({ ...LAYOUT, width: 0 }), "damaged", "width"],
  ["a height of 0", () => laid({ ...LAYOUT, height: 0 }), "damaged", "height"],
  ["a width past 2^31 - 1", () => laid({ ...LAYOUT, width: 2 ** 31 }), "damaged", "wider"],
  ["color type 2 at 4 bits", () => laid({ ...LAYOUT, bitDepth: 4 }), "damaged", "bit depth"],
  ["color type 3 at 16 bits", () => laid({ ...LAYOUT, colorType: 3, bitDepth: 16 }), "damaged", "bit depth"],
  ["color type 0 at 3 bits", () => laid({ ...LAYOUT, colorType: 0, bitDepth: 3 }), "damaged", "bit depth"],
  ["color type 4 at 4 bits", () => laid({ ...LAYOUT, colorType: 4, bitDepth: 4 }), "damaged", "bit depth"],
  ["color type 6 at 1 bit", () => laid({ ...LAYOUT, colorType: 6, bitDepth: 1 }), "damaged", "bit depth"],
  ["color type 5", () => laid({ ...LAYOUT, colorType: 5 }), "damaged", "color type"],
  ["indexed colors with no PLTE", () => indexed([0]), "damaged", "PLTE"],
  ["a PLTE that is not whole entries", () => indexed([0], encodeChunk("PLTE", new Uint8Array(4))), "damaged", "PLTE"],
  ["a PLTE with no entry", () => indexed([0], encodeChunk("PLTE", new Uint8Array(0))), "damaged", "PLTE"],
  [
    "a PLTE with more entries than 2^depth",
    () => {
      const head = headerChunk({ width: 1, height: 1, bitDepth: 1, colorType: 3 })
      return file(head, encodeChunk("PLTE", new Uint8Array(9)), ...dataChunks(Uint8Array.of(0, 0)), END)
    },
    "damaged",
    "PLTE",
  ],
  ["a PLTE after the image data", () => file(HEAD, ...dataChunks(RAW), PALETTE, END), "damaged", "PLTE"],
  ["two PLTE chunks", () => indexed([0], PALETTE, PALETTE), "damaged", "PLTE"],
  [
    "a tRNS with more entries than the palette",
    () => indexed([0], PALETTE, encodeChunk("tRNS", new Uint8Array(3))),
    "damaged",
    "tRNS",
  ],
  ["a pixel whose palette index is past the palette", () => indexed([0, 2], PALETTE), "damaged", "palette index"],
  [
    "a tRNS of the wrong length for a color key",
    () => file(HEAD, encodeChunk("tRNS", new Uint8Array(4)), ...dataChunks(RAW), END),
    "damaged",
    "tRNS",
  ],
  [
    "a critical chunk that is not known",
    () => file(HEAD, encodeChunk("FAKE", new Uint8Array(3)), ...dataChunks(RAW), END),
    "damaged",
    "critical",
  ],
  [
    "image data that is not zlib",
    () => file(HEAD, encodeChunk("IDAT", Uint8Array.of(1, 2, 3, 4, 5)), END),
    "damaged",
    "IDAT",
  ],
  ["image data that ends early", () => file(HEAD, dataChunks(RAW, 8)[0]!, END), "damaged", "ends early"],
  [
    "image data of one row less than the header needs",
    () => file(HEAD, ...dataChunks(RAW.subarray(0, RAW.length - ROW_BYTES)), END),
    "damaged",
    "fewer",
  ],
  [
    "image data of a byte more than the header needs",
    () => file(HEAD, ...dataChunks(Uint8Array.from([...RAW, 0])), END),
    "damaged",
    "more",
  ],
  [
    "a row with a filter type of 5",
    () => file(HEAD, ...dataChunks(Uint8Array.from(RAW, (byte, index) => (index === ROW_BYTES ? 5 : byte))), END),
    "damaged",
    "filter type",
  ],
  [
    "a 1 by 1 image whose data inflates to 32 megabytes",
    () =>
      file(
        headerChunk({ width: 1, height: 1, bitDepth: 8, colorType: 2 }),
        ...dataChunks(new Uint8Array(2 ** 25)),
        END,
      ),
    "damaged",
    "more",
  ],
]

/** The error `decodePng` throws for bytes, which the test expects to be a PngError. */
function failure(bytes: Uint8Array, maxPixels?: number): PngError {
  try {
    decodePng(bytes, { maxPixels })
  } catch (error) {
    expect(error).toBeInstanceOf(PngError)
    return error as PngError
  }
  throw new Error("The bytes were read.")
}

describe("a damaged file", () => {
  for (const [name, make, fault, word] of DAMAGED) {
    test(`${name} is ${fault}`, () => {
      const error = failure(make())
      expect(error.fault).toBe(fault)
      expect(error.message).toMatch(/^[A-Z][^\n]*\.$/)
      expect(error.message).toContain(word)
    })
  }

  test("the header of one that is not a PNG or is cut short is refused the same way", () => {
    expect(() => readPngHeader(new Uint8Array(0))).toThrow(expect.objectContaining({ fault: "not_png" }))
    expect(() => readPngHeader(file(HEAD).subarray(0, 20))).toThrow(expect.objectContaining({ fault: "damaged" }))
    expect(() => readPngHeader(flipped(file(HEAD), 8 + 8 + 2))).toThrow(expect.objectContaining({ fault: "damaged" }))
  })
})

describe("the limit on pixels", () => {
  test("an image of more pixels than `maxPixels` is too_large", () => {
    const error = failure(whole(), 3)
    expect(error.fault).toBe("too_large")
    expect(error.message).toMatch(/^[A-Z][^\n]*\.$/)
  })

  test("an image of exactly `maxPixels` is read", () => {
    expect(decodePng(whole(), { maxPixels: 4 }).rgba.length).toBe(16)
  })

  test("a header of 2^31 - 1 by 2^31 - 1 is too_large before anything is read of the data", () => {
    const side = 2 ** 31 - 1
    const bytes = file(headerChunk({ width: side, height: side, bitDepth: 16, colorType: 6, interlace: 1 }))
    expect(failure(bytes).fault).toBe("too_large")
  })

  test("a small `maxPixels` refuses an image before its data is read", () => {
    const bomb = file(
      headerChunk({ width: 4, height: 4, bitDepth: 8, colorType: 2 }),
      encodeChunk("IDAT", Uint8Array.of(0)),
      END,
    )
    expect(failure(bomb, 8).fault).toBe("too_large")
    expect(failure(bomb).fault).toBe("damaged")
  })

  test("data that inflates far past what the header needs is refused at the cap", () => {
    const stream = deflateSync(new Uint8Array(2 ** 25))
    const bytes = file(
      headerChunk({ width: 1, height: 1, bitDepth: 8, colorType: 6 }),
      encodeChunk("IDAT", stream),
      END,
    )
    const error = failure(bytes)
    expect(error.fault).toBe("damaged")
    expect(error.message).toContain("more bytes")
  })
})
