import { describe, expect, test } from "bun:test"
import { readFileSync, readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
  ENTRY_LABEL,
  JAPANESE,
  entriesOf,
  firstColumnOf,
  labelsOf,
  nameOf,
  sectionsOf,
} from "./skills.markdown.testing"

/** The folder of the motion skill. */
const SKILL = fileURLToPath(new URL("../../skills/webui-motion/", import.meta.url))
/** The folder of its references. */
const REFERENCES = `${SKILL}references/`
/** The folder of the demos the check runs in the browser, with one folder for each reference of entries. */
const DEMOS = fileURLToPath(new URL("../../scripts/fixtures/motion/", import.meta.url))
/** The reference that holds no entry: what holds for every build. */
const BUILDING_GUIDE = "building.md"
/** The first header cell of a table of feel: the skill has one, and the fallbacks have one with the same rows. */
const FEEL_COLUMN_HEADER = "The request asks for"
/** The first header cell of the skill's table of triggers, whose rows are the ten. */
const TRIGGER_COLUMN_HEADER = "Trigger"
/** How many triggers the skill's table lists. */
const TRIGGER_COUNT = 10
/** The level of heading that opens a section of a reference. */
const SECTION_LEVEL = 2
/** The heading of the one section that may hold a value: the fallbacks of the building guide. */
const FALLBACKS_HEADING = "Fallbacks by feel"
/** The heading of the section of a reference that holds no entry. */
const SOURCES_HEADING = "Sources"
/** What every entry says after its name, in this order. */
const ENTRY_PARTS = ["Trigger", "Tell", "Build", "Reduced"]
/** How an entry opens: its name in bold, then its alias in full-width parentheses. Both are captured. */
const ENTRY_NAME = /^- \*\*([^*]+)\*\*（([^）]+)）\. /
/** The line of an entry that lists its triggers; the list is captured. */
const TRIGGER_LINE = /^ {2}- Trigger: (.+)\.$/m
/** What separates two triggers of one entry. */
const BETWEEN_TRIGGERS = ", "
/**
 * An item of the skill's list of names: the reference it links, and the names it gives up to its full stop. Both
 * are captured; the names may run over several lines.
 */
const NAMES_ITEM = /^- \[[^\]]+\]\(references\/([^)]+)\): ([\s\S]+?)\.$/gm
/** What separates two names of that list. */
const BETWEEN_NAMES = ", "
/** A curve written with its numbers, which is a value of somebody's choosing. */
const CURVE_WITH_NUMBERS = /cubic-bezier\(\s*-?[\d.]/
/** A duration or a distance in pixels, which is one too. */
const TIME_OR_DISTANCE = /\b\d+(?:\.\d+)?\s?(?:ms|px)\b|\b\d+(?:\.\d+)?s\b/
/** How the name of a page starts that the check does not take by itself: the page a demo's link leads to. */
const ARRIVAL_MARK = "_"
/** The attribute by which a demo names its entry; the name is captured. */
const DEMO_ENTRY = /data-entry="([^"]+)"/g
/** The attribute by which a demo says what moves; the fields are captured. */
const DEMO_MOVES = /data-moves="([^"]+)"/g

/** The text of the skill's main file. */
const skill = readFileSync(`${SKILL}SKILL.md`, "utf8")
/** The text of the building guide, which holds the fallbacks. */
const building = readFileSync(`${REFERENCES}${BUILDING_GUIDE}`, "utf8")

/** The references of entries, each with the name of its group, which is its demos' folder too. */
const groups = readdirSync(REFERENCES)
  .filter((file) => file.endsWith(".md") && file !== BUILDING_GUIDE)
  .map((file) => {
    const sections = sectionsOf(readFileSync(`${REFERENCES}${file}`, "utf8"), SECTION_LEVEL)
    return {
      file,
      group: file.slice(0, -".md".length),
      entries: entriesOf(sections.filter(({ heading }) => heading !== SOURCES_HEADING)),
    }
  })

/** Every entry of the skill, with the name and the alias its first line gives. */
const entries = groups.flatMap(({ entries }) =>
  entries.map((entry) => {
    const [, name, alias] = ENTRY_NAME.exec(entry) ?? []
    return { entry, name, alias }
  }),
)

/**
 * The pages of one group's demos, each with its text. A page whose name starts with the mark is none: it is where
 * the link of a demo leads, and it repeats that demo's name.
 */
const pagesOf = (group: string) =>
  readdirSync(`${DEMOS}${group}`)
    .filter((file) => file.endsWith(".html") && !file.startsWith(ARRIVAL_MARK))
    .map((file) => ({ file, text: readFileSync(`${DEMOS}${group}/${file}`, "utf8") }))

/** The names the demos of one group give, from every page of its folder. */
const demosOf = (group: string) => pagesOf(group).flatMap(({ text }) => labelsOf(text, DEMO_ENTRY))

describe("the words of feel", () => {
  const asked = firstColumnOf(skill, FEEL_COLUMN_HEADER)

  test("are listed by the skill", () => {
    expect(asked.length).toBeGreaterThan(0)
  })

  test("each have a row in the table of fallbacks, in the same order", () => {
    const fallbacks = sectionsOf(building, SECTION_LEVEL).find(({ heading }) => heading === FALLBACKS_HEADING)
    expect(firstColumnOf(fallbacks?.text ?? "", FEEL_COLUMN_HEADER)).toEqual(asked)
  })
})

describe("a curve with its numbers", () => {
  test("stands in the table of fallbacks and nowhere else", () => {
    const outside = [
      { heading: "SKILL.md", text: skill },
      ...sectionsOf(building, SECTION_LEVEL).filter(({ heading }) => heading !== FALLBACKS_HEADING),
    ]
    expect(outside.filter(({ text }) => CURVE_WITH_NUMBERS.test(text)).map(({ heading }) => heading)).toEqual([])
  })
})

describe("the references of entries", () => {
  test("are each linked from the skill", () => {
    expect(groups.length).toBeGreaterThan(0)
    expect(groups.filter(({ file }) => !skill.includes(`(references/${file})`)).map(({ file }) => file)).toEqual([])
  })

  test("each have their entries listed by name in the skill, in their order", () => {
    const listed = new Map(
      [...skill.matchAll(NAMES_ITEM)].map(([, file, names]) => [file, names.replace(/\s+/g, " ").split(BETWEEN_NAMES)]),
    )
    for (const { file, entries } of groups) {
      const named = entries.map((entry) => ENTRY_NAME.exec(entry)?.[1] ?? nameOf(entry))
      expect({ file, names: listed.get(file) }).toEqual({ file, names: named })
    }
  })

  test("each have a demo of every entry, and no demo of anything else", () => {
    for (const { group, entries } of groups) {
      const named = entries.map((entry) => ENTRY_NAME.exec(entry)?.[1] ?? nameOf(entry))
      expect({ group, demos: demosOf(group).sort() }).toEqual({ group, demos: named.sort() })
    }
  })

  test("have demos that each say what moves, so that the check holds them to it", () => {
    const silent = groups.flatMap(({ group }) =>
      pagesOf(group)
        .filter(({ text }) => labelsOf(text, DEMO_ENTRY).length !== labelsOf(text, DEMO_MOVES).length)
        .map(({ file }) => `${group}/${file}`),
    )
    expect(silent).toEqual([])
  })
})

describe("the entries", () => {
  const triggers = firstColumnOf(skill, TRIGGER_COLUMN_HEADER)

  test("each open with a name and a Japanese alias", () => {
    expect(entries.length).toBeGreaterThan(0)
    const unnamed = entries.filter(({ name, alias }) => !name || !alias || !JAPANESE.test(alias))
    expect(unnamed.map(({ entry }) => nameOf(entry))).toEqual([])
  })

  test("are each filed once", () => {
    const names = entries.map(({ name }) => name)
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([])
  })

  test("each give a trigger, a tell, a build and a reduced form, in that order", () => {
    const incomplete = entries.filter(({ entry }) => labelsOf(entry, ENTRY_LABEL).join() !== ENTRY_PARTS.join())
    expect(incomplete.map(({ name }) => name)).toEqual([])
  })

  test("each name triggers of the skill's ten", () => {
    expect(triggers).toHaveLength(TRIGGER_COUNT)
    const strays = entries.filter(({ entry }) => {
      const listed = TRIGGER_LINE.exec(entry)?.[1]?.split(BETWEEN_TRIGGERS) ?? []
      return listed.length === 0 || listed.some((trigger) => !triggers.includes(trigger))
    })
    expect(strays.map(({ name }) => name)).toEqual([])
  })

  test("hold no duration, distance or curve of their own", () => {
    const valued = entries.filter(({ entry }) => TIME_OR_DISTANCE.test(entry) || CURVE_WITH_NUMBERS.test(entry))
    expect(valued.map(({ name }) => name)).toEqual([])
  })
})
