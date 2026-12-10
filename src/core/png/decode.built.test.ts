import { describe, expect, test } from "bun:test"
import { encodeChunk } from "./chunks"
import { decodePng } from "./decode"
import { readPngHeader } from "./header"
import { END, dataChunks, file, headerChunk, imageData, type ImageSpec } from "./png.built.testing"
import { PATTERN_HEIGHT, PATTERN_WIDTH, paletteAlpha, paletteEntry, patternRgba } from "./png.testing"

/** The kinds of image the files built here come in: how a pixel's samples are made and what they decode to. */
const KINDS = {
  rgb8: {
    colorType: 2,
    bitDepth: 8,
    channels: 3,
    sample: (x: number, y: number, channel: number) => (x * 37 + y * 91 + channel * 53 + 7) % 256,
    pixel: (s: number[]) => [s[0]!, s[1]!, s[2]!, 255],
  },
  rgba16: {
    colorType: 6,
    bitDepth: 16,
    channels: 4,
    sample: (x: number, y: number, channel: number) => (x * 3001 + y * 7919 + channel * 12007 + 5) % 65536,
    pixel: (s: number[]) => s.map((sample) => sample >> 8),
  },
  grey2: {
    colorType: 0,
    bitDepth: 2,
    channels: 1,
    sample: (x: number, y: number) => (x + y * 3) % 4,
    pixel: (s: number[]) => [s[0]! * 85, s[0]! * 85, s[0]! * 85, 255],
  },
} as const

type Kind = keyof typeof KINDS

/** A whole file of one kind, with the chunks around its data given, and the pixels it must decode to. */
function built(kind: Kind, width: number, height: number, extra: Pick<ImageSpec, "interlaced" | "filter"> = {}) {
  const { colorType, bitDepth, channels, sample, pixel } = KINDS[kind]
  const data = imageData({ width, height, bitDepth, channels, sample, ...extra })
  const rgba = Uint8Array.from(
    Array.from({ length: width * height }, (_, n) =>
      pixel(Array.from({ length: channels }, (_, channel) => sample(n % width, Math.floor(n / width), channel))),
    ).flat(),
  )
  const head = headerChunk({ width, height, bitDepth, colorType, interlace: extra.interlaced ? 1 : 0 })
  return { head, data, rgba }
}

describe("every filter type", () => {
  for (const kind of Object.keys(KINDS) as Kind[]) {
    for (const type of [0, 1, 2, 3, 4]) {
      test(`${kind} rows all filtered by type ${type}`, () => {
        const { head, data, rgba } = built(kind, 6, 4, { filter: () => type })
        expect(decodePng(file(head, ...dataChunks(data), END)).rgba).toEqual(rgba)
      })
    }

    test(`${kind} rows each filtered by another type`, () => {
      const { head, data, rgba } = built(kind, 7, 10, { filter: (row) => row % 5 })
      expect(decodePng(file(head, ...dataChunks(data), END)).rgba).toEqual(rgba)
    })
  }
})

describe("Adam7 interlacing", () => {
  const sizes = [
    [1, 1],
    [3, 2],
    [2, 3],
    [5, 1],
    [1, 5],
    [8, 8],
    [9, 9],
    [17, 11],
  ] as const

  for (const kind of Object.keys(KINDS) as Kind[]) {
    for (const [width, height] of sizes) {
      test(`${kind} ${width} by ${height}, some passes empty or not`, () => {
        const { head, data, rgba } = built(kind, width, height, { interlaced: true, filter: (row) => row % 5 })
        expect(decodePng(file(head, ...dataChunks(data), END)).rgba).toEqual(rgba)
      })
    }
  }

  test("a palette image with alpha, 4 bits deep, which no program here wrote interlaced", () => {
    const palette = Uint8Array.from(Array.from({ length: 16 }, (_, index) => paletteEntry(index)).flat())
    const alphas = Uint8Array.from(Array.from({ length: 5 }, (_, index) => paletteAlpha(index)))
    const data = imageData({
      width: PATTERN_WIDTH,
      height: PATTERN_HEIGHT,
      bitDepth: 4,
      channels: 1,
      interlaced: true,
      sample: (x, y) => (x + y * PATTERN_WIDTH) % 16,
    })
    const head = headerChunk({ width: PATTERN_WIDTH, height: PATTERN_HEIGHT, bitDepth: 4, colorType: 3, interlace: 1 })
    const bytes = file(head, encodeChunk("PLTE", palette), encodeChunk("tRNS", alphas), ...dataChunks(data), END)
    expect(decodePng(bytes).rgba).toEqual(patternRgba("palette-alpha", 4))
  })
})

describe("a color key", () => {
  /** The RGBA of a row of 16-bit pixels, each given by its samples, in a file whose `tRNS` chunk holds `key`. */
  function keyed(colorType: 0 | 2, key: number[], pixels: number[][]): Uint8Array {
    const channels = colorType === 0 ? 1 : 3
    const data = imageData({
      width: pixels.length,
      height: 1,
      bitDepth: 16,
      channels,
      sample: (x, _y, channel) => pixels[x]![channel]!,
    })
    const head = headerChunk({ width: pixels.length, height: 1, bitDepth: 16, colorType })
    const stored = Uint8Array.from(key.flatMap((value) => [value >> 8, value & 0xff]))
    return decodePng(file(head, encodeChunk("tRNS", stored), ...dataChunks(data), END)).rgba
  }

  test("is compared with all 16 bits of a grey sample before the sample is reduced", () => {
    expect(keyed(0, [0x1234], [[0x1234], [0x0034], [0x1235]])).toEqual(
      Uint8Array.of(0x12, 0x12, 0x12, 0, 0x00, 0x00, 0x00, 255, 0x12, 0x12, 0x12, 255),
    )
  })

  test("is compared with all 16 bits of each of the three samples of a color", () => {
    const pixels = [
      [0x0102, 0x0304, 0x0506],
      [0x0102, 0x0304, 0x0507],
      [0x0102, 0x0304, 0x0599],
    ]
    expect(keyed(2, [0x0102, 0x0304, 0x0506], pixels)).toEqual(Uint8Array.of(1, 3, 5, 0, 1, 3, 5, 255, 1, 3, 5, 255))
  })

  test("of a type that stores alpha is ignored", () => {
    for (const [colorType, channels, key] of [
      [4, 2, [0, 0]],
      [6, 4, [0, 0, 0, 0, 0, 0]],
    ] as const) {
      const data = imageData({ width: 1, height: 1, bitDepth: 8, channels, sample: () => 0 })
      const head = headerChunk({ width: 1, height: 1, bitDepth: 8, colorType })
      const bytes = file(head, encodeChunk("tRNS", Uint8Array.from(key)), ...dataChunks(data), END)
      expect(decodePng(bytes).rgba).toEqual(Uint8Array.of(0, 0, 0, 0))
    }
  })
})

describe("the chunks around the image data", () => {
  const { head, data, rgba } = built("rgb8", 4, 3, { filter: (row) => row % 5 })

  test.each([1, 2, 3, 7, Infinity])("data chunks of at most %p bytes of the stream, even inside its header", (size) => {
    expect(decodePng(file(head, ...dataChunks(data, size), END)).rgba).toEqual(rgba)
  })

  test("data chunks need not be consecutive", () => {
    const [first, ...rest] = dataChunks(data, 4)
    const bytes = file(head, first!, encodeChunk("tEXt", Uint8Array.of(97, 0, 98)), ...rest, END)
    expect(decodePng(bytes).rgba).toEqual(rgba)
  })

  test("ancillary and animation chunks are ignored, whatever they hold", () => {
    const junk = Uint8Array.from({ length: 40 }, (_, index) => index * 7)
    const ancillary = (...types: string[]) => types.map((type) => encodeChunk(type, junk))
    const bytes = file(
      head,
      ...ancillary("gAMA", "sRGB", "iCCP", "cICP", "cHRM", "bKGD", "pHYs", "tEXt", "zTXt", "tIME", "eXIf", "acTL"),
      ...dataChunks(data, 5).slice(0, 1),
      ...ancillary("fcTL", "fdAT", "teSt"),
      ...dataChunks(data, 5).slice(1),
      ...ancillary("fdAT", "tEXt"),
      END,
    )
    expect(decodePng(bytes).rgba).toEqual(rgba)
  })

  test("bytes after IEND are ignored", () => {
    const whole = file(head, ...dataChunks(data), END)
    const second = Uint8Array.from([...whole, 1, 2, 3, ...whole])
    expect(decodePng(second).rgba).toEqual(rgba)
  })

  test("the header is read from the signature and the IHDR chunk alone", () => {
    expect(readPngHeader(file(head))).toEqual({ width: 4, height: 3, bitDepth: 8, colorType: 2, interlaced: false })
  })
})
