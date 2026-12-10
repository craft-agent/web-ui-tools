import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

/** The folder of the design skill's references. */
const REFERENCES = fileURLToPath(new URL("../../skills/webui-design-craft/references/", import.meta.url))
/** What every sign says after its name, in this order. */
const SIGN_PARTS = ["Costs", "Correction", "Fixed when"]
/** What every mood says, in this order. */
const MOOD_PARTS = ["Made of", "Breaks it", "Watch"]
/** The lines of a direction, in this order. */
const DIRECTION_LINES = ["Product", "Character", "World", "Moments", "Signature"]
/** The heading that ends the groups of signs: what follows it is no sign. */
const AFTER_THE_SIGNS = "After the passes"
/** The heading of the section that holds the table and the sections of the moods. */
const MOODS_HEADING = "The moods"
/** The start of the heading of each worked direction. */
const WORKED_DIRECTION_HEADING = "A worked direction"
/** The header cell of the mood table's name column: the row it sits in lists no mood. */
const MOOD_COLUMN_HEADER = "Mood"
/** The point between two signs: a top-level list item that opens with a bold name. */
const SIGN_START = /^(?=- \*\*)/m
/** A label of a sign, a nested list item such as `  - Costs:`; the label is captured. */
const SIGN_LABEL = /^ {2}- ([A-Z][a-z ]+):/gm
/** A row of the mood table, whose first cell is captured as the mood's name. */
const MOOD_ROW = /^\| ([A-Z][A-Za-z ]+?) +\|/gm
/** A label of a mood, a list item such as `- **Watch**:`; the label is captured. */
const MOOD_LABEL = /^- \*\*([A-Za-z ]+)\*\*:/gm
/** A line of a worked direction, a quoted list item such as `> - Signature:`; the label is captured. */
const DIRECTION_LINE = /^> - ([A-Z][a-z]+):/gm

/** The text of one reference. */
const reference = (name: string) => readFileSync(`${REFERENCES}${name}`, "utf8")

/** The sections of a Markdown text at one level of heading, each with its heading's text. */
function sectionsOf(markdown: string, level: number): { heading: string; text: string }[] {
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
const labelsOf = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]!)

describe("the signs", () => {
  const groups = sectionsOf(reference("signs.md"), 2)
  const signs = groups
    .slice(
      0,
      groups.findIndex(({ heading }) => heading === AFTER_THE_SIGNS),
    )
    .flatMap(({ text }) => text.split(SIGN_START).filter((entry) => entry.startsWith("- **")))

  test("are there, in their groups", () => {
    expect(signs.length).toBeGreaterThan(0)
  })

  test("each say what the sign costs, its correction and when it is fixed", () => {
    const incomplete = signs
      .filter((sign) => labelsOf(sign, SIGN_LABEL).join() !== SIGN_PARTS.join())
      .map((sign) => sign.split("\n")[0])
    expect(incomplete).toEqual([])
  })
})

describe("the directions", () => {
  const sections = sectionsOf(reference("directions.md"), 2)
  const moods = sections.find(({ heading }) => heading === MOODS_HEADING)?.text ?? ""

  test("describe each mood the table lists, by what it is made of, what breaks it and what to watch", () => {
    const listed = labelsOf(moods, MOOD_ROW).filter((name) => name !== MOOD_COLUMN_HEADER)
    const described = sectionsOf(moods, 3)
    expect(listed.length).toBeGreaterThan(0)
    expect(described.map(({ heading }) => heading)).toEqual(listed)
    const incomplete = described
      .filter(({ text }) => labelsOf(text, MOOD_LABEL).join() !== MOOD_PARTS.join())
      .map(({ heading }) => heading)
    expect(incomplete).toEqual([])
  })

  test("work two directions through, each with its five lines", () => {
    const worked = sections.filter(({ heading }) => heading.startsWith(WORKED_DIRECTION_HEADING))
    expect(worked).toHaveLength(2)
    for (const { text } of worked) {
      expect(labelsOf(text, DIRECTION_LINE).slice(0, DIRECTION_LINES.length)).toEqual(DIRECTION_LINES)
    }
  })
})
