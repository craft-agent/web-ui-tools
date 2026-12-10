import { afterEach, describe, expect, test } from "bun:test"
import { Buffer } from "node:buffer"
import { removeTempDirs } from "../engine/engine.testing"
import { MAX_RESULT_BYTES } from "../page/limits"
import { MAX_READING_CHARACTERS, MAX_READING_LINES } from "./ocr/cut"
import { callText, contextOf, fakeTesseract, prints, textSetup, tsvOf } from "./read.text.testing"

afterEach(removeTempDirs)

/** The text of line `index`, 8 characters. */
const shortLine = (index: number): string => `line ${String(index).padStart(3, "0")}`

/** The text of line `index` of a reading that is as large as the limits let one be: 20 characters, the last one unlike the rest. */
const wideLine = (index: number): string =>
  index === MAX_READING_LINES - 1 ? "needle-in-last-line!" : `row-${String(index).padStart(3, "0")}-xxxxxxxxxxxx`

/** The result of a call whose fake Tesseract prints `tsv` for each run named in `keys`, and nothing for the others. */
async function readWith(tsv: string, keys: string[], find?: string[]) {
  const fake = await fakeTesseract(Object.fromEntries(keys.map((key) => [key, prints(tsv)])))
  return callText(contextOf(await textSetup(fake.env)), { find })
}

/** The code points of the text of a reading's lines. */
function charactersOf(lines: readonly { text: string }[]): number {
  return lines.reduce((sum, { text }) => sum + Array.from(text).length, 0)
}

describe("the lines of a reading", () => {
  test("keep at most 200, the rest left out from the end, and cut.lines counts them", async () => {
    const lines = Array.from({ length: 300 }, (_, index) => shortLine(index))
    const result = await readWith(tsvOf(lines), ["original-3"])
    expect(result.readings?.[0]?.lines).toHaveLength(200)
    expect(result.readings?.[0]?.lines.at(-1)?.text).toBe(shortLine(199))
    expect(result.cut).toEqual({ lines: 100 })
  })

  test("keep at most 4,000 characters, counted in code points over the lines", async () => {
    const lines = Array.from({ length: 50 }, (_, index) => `${String(index).padStart(2, "0")}${"あ".repeat(98)}`)
    const result = await readWith(tsvOf(lines), ["original-3"])
    const kept = result.readings![0]!.lines
    expect(kept).toHaveLength(40)
    expect(charactersOf(kept)).toBe(MAX_READING_CHARACTERS)
    expect(result.cut).toEqual({ lines: 10 })
  })

  test("that fit both limits are all kept, and no cut is given", async () => {
    const lines = Array.from({ length: MAX_READING_LINES }, (_, index) => wideLine(index))
    const result = await readWith(tsvOf(lines), ["original-3"])
    expect(result.readings?.[0]?.lines).toHaveLength(MAX_READING_LINES)
    expect("cut" in result).toBe(false)
  })

  test("are searched whole: a string in a line that was left out is still found, at its place in the reading", async () => {
    const lines = Array.from({ length: 300 }, (_, index) => shortLine(index))
    const result = await readWith(tsvOf(lines), ["original-3"], ["LINE 299"])
    expect(result.find).toEqual([{ text: "LINE 299", found: true, in: [{ reading: 0, lines: [299] }], searched: 4 }])
  })
})

describe("the readings of a result over its byte budget", () => {
  test("lose their last lines, the fullest reading first, until the result fits", async () => {
    const lines = Array.from({ length: MAX_READING_LINES }, (_, index) => wideLine(index))
    const result = await readWith(
      tsvOf(lines),
      ["original-3", "original-11", "foreground-3", "foreground-11"],
      ["needle-in-last-line"],
    )
    const bytes = Buffer.byteLength(JSON.stringify(result))
    expect(bytes).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(bytes).toBeGreaterThan(MAX_RESULT_BYTES - 200)
    const kept = result.readings!.map(({ lines: each }) => each.length)
    expect(result.cut?.lines).toBe(4 * MAX_READING_LINES - kept.reduce((sum, count) => sum + count, 0))
    expect(result.cut?.lines).toBeGreaterThan(0)
    expect(Math.max(...kept) - Math.min(...kept)).toBeLessThanOrEqual(1)
    expect(kept).toEqual([...kept].sort((a, b) => a - b))
  })

  test("leave find whole: a string in a line that was cut is found in every reading, at its place", async () => {
    const lines = Array.from({ length: MAX_READING_LINES }, (_, index) => wideLine(index))
    const result = await readWith(
      tsvOf(lines),
      ["original-3", "original-11", "foreground-3", "foreground-11"],
      ["needle-in-last-line"],
    )
    expect(result.find).toEqual([
      {
        text: "needle-in-last-line",
        found: true,
        in: [0, 1, 2, 3].map((reading) => ({ reading, lines: [MAX_READING_LINES - 1] })),
        searched: 4,
      },
    ])
    expect(result.readings?.some(({ lines: kept }) => kept.length < MAX_READING_LINES)).toBe(true)
  })
})
