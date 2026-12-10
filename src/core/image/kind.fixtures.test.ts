import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { ImageKindError, readImageKind, type ImageKind } from "./kind"

const DIR = new URL("./fixtures/", import.meta.url)

/** The directory of the PNG fixtures, one of which is checked here. */
const PNG_DIR = new URL("../png/fixtures/", import.meta.url)

/** The longest prefix of a fixture the truncation tests try. */
const MAX_PREFIX = 64

/** The kind each fixture file's name says; a file of the directory with no row here fails the test below. */
const EXPECTED: Readonly<Record<string, ImageKind>> = {
  "jpeg-magick-13x7.jpg": { type: "jpeg", width: 13, height: 7 },
  "jpeg-magick-progressive-13x7.jpg": { type: "jpeg", width: 13, height: 7 },
  "jpeg-pillow-13x7.jpg": { type: "jpeg", width: 13, height: 7 },
  "jpeg-pillow-progressive-13x7.jpg": { type: "jpeg", width: 13, height: 7 },
  "jpeg-pillow-grey-13x7.jpg": { type: "jpeg", width: 13, height: 7 },
  "gif-magick-13x7.gif": { type: "gif", width: 13, height: 7 },
  "gif-pillow-13x7.gif": { type: "gif", width: 13, height: 7 },
  "webp-magick-lossy-13x7.webp": { type: "webp", width: 13, height: 7 },
  "webp-pillow-lossy-13x7.webp": { type: "webp", width: 13, height: 7 },
  "webp-magick-lossless-13x7.webp": { type: "webp", width: 13, height: 7 },
  "webp-pillow-lossless-13x7.webp": { type: "webp", width: 13, height: 7 },
  "webp-pillow-alpha-13x7.webp": { type: "webp", width: 13, height: 7 },
  "bmp-magick-core-13x7.bmp": { type: "bmp", width: 13, height: 7 },
  "bmp-magick-v3-13x7.bmp": { type: "bmp", width: 13, height: 7 },
  "bmp-pillow-13x7.bmp": { type: "bmp", width: 13, height: 7 },
  "bmp-magick-13x7.bmp": { type: "bmp", width: 13, height: 7 },
  "ico-magick-32.ico": { type: "ico", width: 32, height: 32, images: 1 },
  "ico-pillow-bmp-16-32.ico": { type: "ico", width: 32, height: 32, images: 2 },
  "ico-pillow-png-16-32-48.ico": { type: "ico", width: 48, height: 48, images: 3 },
  "ico-pillow-256.ico": { type: "ico", width: 256, height: 256, images: 1 },
}

/** The fixture files of the directory, without its README. */
const FILES = readdirSync(DIR).filter((file) => file !== "README.md")

/** The bytes of a fixture. */
function read(file: string): Uint8Array {
  return readFileSync(new URL(file, DIR))
}

/** What `readImageKind` gives for the bytes: the kind, or the fault of its error. */
function outcome(bytes: Uint8Array): ImageKind | string {
  try {
    return readImageKind(bytes)
  } catch (error) {
    if (error instanceof ImageKindError) return error.fault
    throw error
  }
}

describe("the fixture files", () => {
  test("every file of the directory has a row of the table", () => {
    expect(FILES.filter((file) => !Object.hasOwn(EXPECTED, file))).toEqual([])
  })

  test("every row of the table has a file", () => {
    expect(Object.keys(EXPECTED).filter((file) => !FILES.includes(file))).toEqual([])
  })

  for (const file of FILES) {
    test(`${file} gives the kind its name says`, () => {
      expect(readImageKind(read(file))).toEqual(EXPECTED[file]!)
    })
  }

  test("a PNG the engine wrote gives its size", () => {
    const bytes = readFileSync(new URL("engine-screenshot.png", PNG_DIR))
    expect(readImageKind(bytes)).toEqual({ type: "png", width: 240, height: 240 })
  })
})

describe("a fixture file cut short", () => {
  for (const file of FILES) {
    test(`every prefix of ${file} gives its kind or a fault of the reader`, () => {
      const bytes = read(file)
      for (let length = 0; length <= Math.min(MAX_PREFIX, bytes.length); length++) {
        const result = outcome(bytes.subarray(0, length))
        if (typeof result !== "string") expect(result).toEqual(EXPECTED[file]!)
        else expect(["damaged", "not_image"]).toContain(result)
      }
    })

    test(`${file} cut before its header ends is never a kind`, () => {
      const bytes = read(file)
      expect(typeof outcome(bytes.subarray(0, 9))).toBe("string")
    })
  }
})
