import type { ImageFound } from "../schemas"
import type { OcrLine } from "./types"

/** What is left out of a text before it is compared: every run of white space. */
const WHITE_SPACE = /\s+/gu

/** A reading's text as it is searched: its lines' normalized texts joined with nothing between, and where each line ends in it. */
interface Searchable {
  readonly whole: string
  /** The end of each line in `whole`, exclusive; a line with no character ends where the one before it does. */
  readonly ends: readonly number[]
}

/** A text as it is compared: after Unicode normalization (NFKC), in lower case, with no white space. */
export function normalizeForFind(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(WHITE_SPACE, "")
}

/** The text of a reading's lines as it is searched. */
function searchableOf(lines: readonly OcrLine[]): Searchable {
  const ends: number[] = []
  let whole = ""
  for (const line of lines) {
    whole += normalizeForFind(line.text)
    ends.push(whole.length)
  }
  return { whole, ends }
}

/** The place of the line that holds the character at `position`: the first line that ends after it. */
function lineAt(ends: readonly number[], position: number): number {
  let low = 0
  let high = ends.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (ends[middle]! > position) high = middle
    else low = middle + 1
  }
  return low
}

/** The places of the lines every occurrence of `needle` lies in, each once and in order. */
function linesHolding({ whole, ends }: Searchable, needle: string): number[] {
  const lines = new Set<number>()
  for (let at = whole.indexOf(needle); at !== -1; at = whole.indexOf(needle, at + 1)) {
    const last = lineAt(ends, at + needle.length - 1)
    for (let line = lineAt(ends, at); line <= last; line++) lines.add(line)
  }
  return [...lines].sort((a, b) => a - b)
}

/**
 * Looks for each of `strings` in the whole of each reading, as the readings are (before any cut): a string is found
 * in a reading when its normalized form is a substring of the reading's normalized lines joined, white space and case
 * set aside, so a string broken over two lines or between an engine's words is found. Each entry gives the string as
 * it was given, whether it was found (null when there was no reading to search), the readings that hold it by their
 * place and the places of the lines it lies in, and how many readings were searched.
 */
export function findStrings(
  readings: readonly { readonly lines: readonly OcrLine[] }[],
  strings: readonly string[],
): ImageFound[] {
  const searchable = readings.map(({ lines }) => searchableOf(lines))
  return strings.map((text) => {
    const needle = normalizeForFind(text)
    const holding = needle === "" ? [] : searchable.map((reading) => linesHolding(reading, needle))
    const places = holding.flatMap((lines, reading) => (lines.length > 0 ? [{ reading, lines }] : []))
    return {
      text,
      found: readings.length === 0 ? null : places.length > 0,
      in: places,
      searched: readings.length,
    }
  })
}
