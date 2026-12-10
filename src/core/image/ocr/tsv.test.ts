import { describe, expect, test } from "bun:test"
import { fixture } from "./ocr.testing"
import { OcrOutputError } from "./run"
import { parseTsv } from "./tsv"

const HEADER = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext"

/** A row of the output: the numbers of its columns by name, and its text. */
function row(
  columns: Partial<Record<"level" | "block" | "line" | "left" | "top" | "width" | "height", number>>,
  conf: string,
  text: string,
) {
  const { level = 5, block = 1, line = 1, left = 10, top = 20, width = 30, height = 8 } = columns
  return [level, 1, block, 1, line, 1, left, top, width, height, conf, text].join("\t")
}

/** The output with the header, the rows and a closing newline. */
function outputOf(...rows: string[]): string {
  return `${[HEADER, ...rows].join("\n")}\n`
}

function parseError(text: string): string {
  try {
    parseTsv(text)
  } catch (error) {
    expect(error).toBeInstanceOf(OcrOutputError)
    return (error as Error).message
  }
  throw new Error("The output was read.")
}

describe("parseTsv on Tesseract's own output", () => {
  test("three words of one line are one line, boxed around them, with the lowest confidence", async () => {
    expect(parseTsv(await fixture("words-one-line.tsv"))).toEqual([
      { text: "Hello World 123", box: { x: 350, y: 288, width: 502, height: 53 }, confidence: 0.96 },
    ])
  })

  test("two blocks are two lines, in the order they appear", async () => {
    expect(parseTsv(await fixture("two-lines.tsv"))).toEqual([
      {
        text: "Quarterly report for the team",
        box: { x: 352, y: 80, width: 495, height: 36 },
        confidence: 0.96,
      },
      {
        text: "Numbers are up 12 percent since March",
        box: { x: 421, y: 160, width: 357, height: 19 },
        confidence: 0.96,
      },
    ])
  })

  test("sparse text gives each of its lines, the lowest confidence of each", async () => {
    expect(parseTsv(await fixture("sparse-three-lines.tsv"))).toEqual([
      { text: "Quarterly report for the team", box: { x: 351, y: 79, width: 496, height: 37 }, confidence: 0.96 },
      {
        text: "Numbers are up 12 percent since March",
        box: { x: 421, y: 160, width: 357, height: 19 },
        confidence: 0.96,
      },
      { text: "draft do not share", box: { x: 20, y: 596, width: 141, height: 14 }, confidence: 0.94 },
    ])
  })

  test("Japanese words are joined by one space, as Tesseract gives them", async () => {
    expect(parseTsv(await fixture("japanese.tsv"))).toEqual([
      { text: "売上 ダッ シュ ボー ド 2026", box: { x: 221, y: 279, width: 758, height: 74 }, confidence: 0.92 },
    ])
  })

  test("a page with no word is a reading with no line", async () => {
    expect(parseTsv(await fixture("blank.tsv"))).toEqual([])
  })
})

describe("parseTsv on lines", () => {
  test("words are grouped by block, paragraph and line, not by line number alone", () => {
    const lines = parseTsv(
      outputOf(
        row({ block: 1, line: 1 }, "90", "a"),
        row({ block: 2, line: 1 }, "90", "b"),
        row({ block: 1, line: 1 }, "90", "c"),
      ),
    )
    expect(lines.map((line) => line.text)).toEqual(["a c", "b"])
  })

  test("the box is the smallest around the words' boxes", () => {
    const [line] = parseTsv(
      outputOf(
        row({ left: 10, top: 20, width: 30, height: 8 }, "90", "a"),
        row({ left: 50, top: 18, width: 5, height: 20 }, "90", "b"),
      ),
    )
    expect(line?.box).toEqual({ x: 10, y: 18, width: 45, height: 20 })
  })

  test("the confidence is the lowest of the words', as a fraction rounded to two decimals", () => {
    const [line] = parseTsv(outputOf(row({}, "96.5", "a"), row({}, "88.4", "b"), row({}, "99.9", "c")))
    expect(line?.confidence).toBe(0.88)
  })

  test("a confidence below 0 or above 100 is held to 0 or 1", () => {
    expect(parseTsv(outputOf(row({}, "-1", "a")))[0]?.confidence).toBe(0)
    expect(parseTsv(outputOf(row({}, "130", "a")))[0]?.confidence).toBe(1)
  })

  test("rows of other levels are skipped even when they hold text", () => {
    expect(parseTsv(outputOf(row({ level: 4 }, "90", "not a word"), row({}, "90", "word")))).toHaveLength(1)
  })

  test("a word that is only white space is not a word", () => {
    expect(parseTsv(outputOf(row({}, "90", " "), row({}, "90", " ")))).toEqual([])
  })

  test("the text is everything after the eleventh tab", () => {
    expect(parseTsv(outputOf(row({}, "90", "a\tb")))[0]?.text).toBe("a\tb")
  })

  test("a carriage return before each newline is no part of the output", () => {
    const text = outputOf(row({}, "90", "word")).replaceAll("\n", "\r\n")
    expect(parseTsv(text)[0]?.text).toBe("word")
  })
})

describe("parseTsv refuses output it cannot read", () => {
  test.each([
    ["no output", ""],
    ["a wrong header", "level\tpage_num\n"],
    ["a header with its columns in another order", `${HEADER.replace("left\ttop", "top\tleft")}\n`],
    ["a header and a space", `${HEADER} \n`],
  ])("%s says it has no header", (_name, text) => {
    expect(parseError(text)).toBe("The output does not begin with the header of the TSV format.")
  })

  test("a row with fewer than twelve fields is named by its count", () => {
    expect(parseError(outputOf("5\t1\t1\t1\t1\t1\t10\t20\t30\t8\t90"))).toBe(
      "A row of the output has 11 columns, not 12.",
    )
  })

  test("a number that is no number is named by its column", () => {
    expect(parseError(outputOf(row({}, "high", "a")))).toBe("The conf column of a row is not a number.")
    expect(parseError(outputOf(row({}, "90", "a").replace("\t10\t", "\t\t")))).toBe(
      "The left column of a row is not a number.",
    )
  })

  test("one bad row spoils the output even after good ones", () => {
    expect(() => parseTsv(outputOf(row({}, "90", "a"), "5\t1"))).toThrow(OcrOutputError)
  })
})
