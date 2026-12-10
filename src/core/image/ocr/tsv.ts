import { OcrOutputError } from "./run"
import type { OcrLine } from "./types"

/** The columns of Tesseract's TSV output, in order. */
const COLUMNS = [
  "level",
  "page_num",
  "block_num",
  "par_num",
  "line_num",
  "word_num",
  "left",
  "top",
  "width",
  "height",
  "conf",
  "text",
] as const

/** The tab that separates the columns. */
const SEPARATOR = "\t"
/** The columns before `text`, which are numbers. */
const NUMBER_COLUMNS = COLUMNS.length - 1
/** The positions of the columns the reader uses. */
const LEVEL = 0
const PAGE = 1
const BLOCK = 2
const PARAGRAPH = 3
const LINE = 4
const LEFT = 6
const TOP = 7
const WIDTH = 8
const HEIGHT = 9
const CONFIDENCE = 10
/** The level of a row that holds one word. */
const WORD_LEVEL = 5
/** How a number is written in the output. */
const NUMBER = /^-?\d+(?:\.\d+)?$/
/** What Tesseract's confidence is a percentage of. */
const PERCENT = 100

/** What a line collects while its words are read. */
interface LineParts {
  readonly words: string[]
  left: number
  top: number
  right: number
  bottom: number
  confidence: number
}

/** The row's columns, the numbers read; refuses a row with too few columns or a number that is none. */
function readRow(row: string): { numbers: number[]; text: string } {
  const fields = row.split(SEPARATOR)
  if (fields.length < COLUMNS.length) {
    throw new OcrOutputError(`A row of the output has ${fields.length} columns, not ${COLUMNS.length}.`)
  }
  const numbers = fields.slice(0, NUMBER_COLUMNS).map((field, index) => {
    if (!NUMBER.test(field)) throw new OcrOutputError(`The ${COLUMNS[index]} column of a row is not a number.`)
    return Number(field)
  })
  return { numbers, text: fields.slice(NUMBER_COLUMNS).join(SEPARATOR) }
}

/** The line a finished set of words makes. */
function lineOf(parts: LineParts): OcrLine {
  return {
    text: parts.words.join(" "),
    box: { x: parts.left, y: parts.top, width: parts.right - parts.left, height: parts.bottom - parts.top },
    confidence: Math.min(1, Math.max(0, Math.round(parts.confidence) / PERCENT)),
  }
}

/**
 * The lines of Tesseract's TSV output. Words (level 5 rows whose text is not blank) of one page, block, paragraph and
 * line make one line, in the order the lines first appear: the words joined by one space, the smallest box around
 * them, and the lowest of their confidences from 0 to 1 to two decimals. Rows of other levels are skipped. Output
 * with no header, a row with too few columns or a number that is none is not read, and throws `OcrOutputError`.
 */
export function parseTsv(text: string): OcrLine[] {
  const [header, ...rows] = text.split(/\r?\n/)
  if (header !== COLUMNS.join(SEPARATOR)) {
    throw new OcrOutputError("The output does not begin with the header of the TSV format.")
  }
  const lines = new Map<string, LineParts>()
  for (const row of rows) {
    if (row === "") continue
    const { numbers, text: word } = readRow(row)
    if (numbers[LEVEL] !== WORD_LEVEL || word.trim() === "") continue
    const left = numbers[LEFT]!
    const top = numbers[TOP]!
    const right = left + numbers[WIDTH]!
    const bottom = top + numbers[HEIGHT]!
    const confidence = numbers[CONFIDENCE]!
    const key = [PAGE, BLOCK, PARAGRAPH, LINE].map((column) => numbers[column]).join(SEPARATOR)
    const parts = lines.get(key)
    if (parts === undefined) {
      lines.set(key, { words: [word], left, top, right, bottom, confidence })
    } else {
      parts.words.push(word)
      parts.left = Math.min(parts.left, left)
      parts.top = Math.min(parts.top, top)
      parts.right = Math.max(parts.right, right)
      parts.bottom = Math.max(parts.bottom, bottom)
      parts.confidence = Math.min(parts.confidence, confidence)
    }
  }
  return [...lines.values()].map(lineOf)
}
