import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

/** The folder of the motion skill. */
const SKILL = fileURLToPath(new URL("../../skills/webui-motion/", import.meta.url))
/** The first header cell of a table of feel: the skill has one, and the fallbacks have one with the same rows. */
const FEEL_COLUMN_HEADER = "The request asks for"
/** The heading of the one section that may hold a value: the fallbacks of the building guide. */
const FALLBACKS_HEADING = "Fallbacks by feel"
/** A curve written with its numbers, which is a value of somebody's choosing. */
const CURVE_WITH_NUMBERS = /cubic-bezier\(\s*-?[\d.]/

/** The text of the skill's main file. */
const skill = readFileSync(`${SKILL}SKILL.md`, "utf8")
/** The text of the building guide, which holds the fallbacks. */
const building = readFileSync(`${SKILL}references/building.md`, "utf8")

/** The cells of one row of a Markdown table; none for a line that is no row. */
const cellsOf = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim())

/** The first cells of the rows under the table header that starts with the given cell, in order. */
function firstColumnOf(markdown: string, header: string): string[] {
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

/** The sections of a Markdown text at the second level of heading, each with its heading's text. */
const sectionsOf = (markdown: string) =>
  markdown
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [heading = "", ...lines] = section.split("\n")
      return { heading: heading.trim(), text: lines.join("\n") }
    })

describe("the words of feel", () => {
  const asked = firstColumnOf(skill, FEEL_COLUMN_HEADER)

  test("are listed by the skill", () => {
    expect(asked.length).toBeGreaterThan(0)
  })

  test("each have a row in the table of fallbacks, in the same order", () => {
    const fallbacks = sectionsOf(building).find(({ heading }) => heading === FALLBACKS_HEADING)
    expect(firstColumnOf(fallbacks?.text ?? "", FEEL_COLUMN_HEADER)).toEqual(asked)
  })
})

describe("a curve with its numbers", () => {
  test("stands in the table of fallbacks and nowhere else", () => {
    const outside = [
      { heading: "SKILL.md", text: skill },
      ...sectionsOf(building).filter(({ heading }) => heading !== FALLBACKS_HEADING),
    ]
    expect(outside.filter(({ text }) => CURVE_WITH_NUMBERS.test(text)).map(({ heading }) => heading)).toEqual([])
  })
})
