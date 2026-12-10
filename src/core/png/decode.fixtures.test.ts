import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { isPng } from "./chunks"
import { decodePng } from "./decode"
import { readPngHeader } from "./header"
import { PATTERNS, PATTERN_HEIGHT, PATTERN_WIDTH, parseFixtureName, patternRgba, type PatternName } from "./png.testing"

const DIR = new URL("./fixtures/", import.meta.url)

/** The fixture the browser engine wrote, which is not one of the patterns. */
const ENGINE_SCREENSHOT = "engine-screenshot.png"

/** The SHA-256 of the engine screenshot's pixels as 8-bit RGBA, computed with Pillow. */
const ENGINE_DIGEST = "46b6cbac75486be04debefca4e7bade2cbf0cf114680347b4dd82e012147b916"

/** The fixture files of the patterns, by name. */
const FILES = readdirSync(DIR).filter((file) => file.endsWith(".png") && file !== ENGINE_SCREENSHOT)

/** The bytes of a fixture. */
function read(file: string): Uint8Array {
  return readFileSync(new URL(file, DIR))
}

/** The `<pattern>-<depth>` pairs that have no file of the given interlacing. */
function missing(interlaced: boolean): string[] {
  const wanted = Object.entries(PATTERNS).flatMap(([name, { depths }]) => depths.map((depth) => `${name}-${depth}`))
  const held = FILES.map(parseFixtureName).flatMap((fixture) =>
    fixture?.interlaced === interlaced ? [`${fixture.pattern}-${fixture.depth}`] : [],
  )
  return wanted.filter((key) => !held.includes(key))
}

describe("the pattern fixtures", () => {
  test("every file is named for a pattern", () => {
    expect(FILES.filter((file) => parseFixtureName(file) === undefined)).toEqual([])
  })

  test("every pattern at every depth has a file that is not interlaced", () => {
    expect(missing(false)).toEqual([])
  })

  test("every pattern at every depth has an interlaced file but one, which no program could write", () => {
    expect(missing(true)).toEqual(["palette-alpha-4"])
  })

  for (const file of FILES) {
    const fixture = parseFixtureName(file)!
    const { colorType } = PATTERNS[fixture.pattern as PatternName]

    test(`${file} has the header its name says`, () => {
      expect(readPngHeader(read(file))).toEqual({
        width: PATTERN_WIDTH,
        height: PATTERN_HEIGHT,
        bitDepth: fixture.depth as 1 | 2 | 4 | 8 | 16,
        colorType,
        interlaced: fixture.interlaced,
      })
    })

    test(`${file} decodes to its pattern`, () => {
      const image = decodePng(read(file))
      expect(image.header).toEqual(readPngHeader(read(file)))
      expect(image.rgba).toEqual(patternRgba(fixture.pattern, fixture.depth))
    })
  }
})

describe("the screenshot the engine wrote", () => {
  test("decodes to the pixels Pillow reads", () => {
    const bytes = read(ENGINE_SCREENSHOT)
    expect(isPng(bytes)).toBe(true)
    const image = decodePng(bytes)
    expect(image.header).toEqual({ width: 240, height: 240, bitDepth: 8, colorType: 2, interlaced: false })
    expect(image.rgba.length).toBe(240 * 240 * 4)
    expect(createHash("sha256").update(image.rgba).digest("hex")).toBe(ENGINE_DIGEST)
  })
})
