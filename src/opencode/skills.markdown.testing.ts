/** A Japanese character: kana or a CJK ideograph. */
export const JAPANESE = /[぀-ヿ一-鿿]/
/** How an entry of a reference opens: a top-level list item with a bold name. */
const ENTRY_OPENING = "- **"
/** The point between two entries of a reference. */
const ENTRY_START = /^(?=- \*\*)/m
/** A label of an entry, a nested list item such as `  - Costs:`; the label is captured. */
export const ENTRY_LABEL = /^ {2}- ([A-Z][a-z ]+):/gm

/** A part of a Markdown text under one heading. */
type Section = { heading: string; text: string }

/** The sections of a Markdown text at one level of heading, each with its heading's text. */
export function sectionsOf(markdown: string, level: number): Section[] {
  const marks = "#".repeat(level)
  return markdown
    .split(new RegExp(`^${marks} `, "m"))
    .slice(1)
    .map((section) => {
      const [heading = "", ...lines] = section.split("\n")
      return { heading: heading.trim(), text: lines.join("\n") }
    })
}

/** The labels a text gives, in order, by the pattern that finds one. */
export const labelsOf = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]!)

/** The entries of some sections, each from its bold name to the entry that follows. */
export const entriesOf = (sections: { text: string }[]) =>
  sections.flatMap(({ text }) => text.split(ENTRY_START).filter((entry) => entry.startsWith(ENTRY_OPENING)))

/** The first line of an entry, which names it. */
export const nameOf = (entry: string) => entry.split("\n")[0]

/** The cells of one row of a Markdown table; none for a line that is no row. */
const cellsOf = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim())

/** The first cells of the rows under the table header that starts with the given cell, in order. */
export function firstColumnOf(markdown: string, header: string): string[] {
  const lines = markdown.split("\n")
  const start = lines.findIndex((line) => cellsOf(line)[0] === header)
  if (start === -1) return []
  const rows: string[] = []
  // The header row and the rule under it come first; the rows follow.
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break
    rows.push(cellsOf(line)[0] ?? "")
  }
  return rows
}
