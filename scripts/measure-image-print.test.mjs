import { describe, expect, test } from "bun:test"
import { ANSWER, MEASURES, REFUSAL } from "./measure-image-compare.mjs"
import { findOf, gridImages } from "./measure-image-grid.mjs"
import { reportText } from "./measure-image-print.mjs"
import { textRecord } from "./measure-image-words.mjs"

const REVISION = "6f79aaacd121e63c31290917a93052df807c29ac"
/** The answers of a file: every measure agrees except those named, which differ. */
const answers = (differ = {}, tie = false) =>
  MEASURES.map((measure) =>
    measure in differ
      ? { measure, answer: ANSWER.differ, left: differ[measure][0], right: differ[measure][1] }
      : tie && measure === "contrast"
        ? { measure, answer: ANSWER.notCompared, why: "tie" }
        : { measure, answer: ANSWER.agree, left: "x", right: "x" },
  )
const read = { type: "png", width: 8, height: 8 }
const readerRead = { mode: "RGB", width: 8, height: 8 }

const pngsuite = [
  { file: "basn0g01.png", refusal: null, tool: read, reader: readerRead, answers: answers({}, true) },
  {
    file: "tbbn0g04.png",
    refusal: null,
    tool: read,
    reader: readerRead,
    answers: answers({ alpha: ["min 0, max 255, 464 not opaque", "min 255, max 255, 0 not opaque"] }),
  },
  {
    file: "xcsn0g01.png",
    refusal: REFUSAL.tool,
    tool: { refused: "invalid_argument: bad checksum" },
    reader: { mode: "1", width: 32, height: 32 },
    answers: [],
  },
  {
    file: "xhdn0g08.png",
    refusal: REFUSAL.both,
    tool: { refused: "invalid_argument: x" },
    reader: { refused: "OSError: y" },
    answers: [],
  },
]

const ways = (tool, reader, both) => ({ tool_drawn: tool, reader_drawn: reader, tool_reader: both })
const drawn = [
  {
    name: "rgb8-rect",
    form: "rgb8",
    width: 8,
    height: 8,
    refusal: null,
    tool: read,
    reader: readerRead,
    ways: ways(answers(), answers(), answers()),
  },
  {
    ...{ name: "rgb8-tie", form: "rgb8", width: 8, height: 4, refusal: null, tool: read, reader: readerRead },
    ways: ways(answers({ size: ["8x4", "4x4"] }), answers(), answers({ size: ["8x4", "8x8"] })),
  },
  {
    name: "grey8-bare",
    form: "grey8",
    width: 5,
    height: 4,
    refusal: REFUSAL.reader,
    tool: read,
    reader: { refused: "OSError: z" },
    ways: ways(answers(), null, null),
  },
]

const images = gridImages()
const imageOf = (id) => images.find((one) => one.id === id)
/** The tool's reply for an image: the strings at the positions found are found in two of the four readings. */
function reply(image, found, extra = {}) {
  return {
    result: {
      readings: ["original", "foreground"].flatMap((on) =>
        [3, 11].map((mode) => ({ engine: "tesseract", version: "5.5.2", image: on, mode, lines: [] })),
      ),
      failed: [],
      not_run: [],
      find: findOf(image).map((text, at) => ({
        text,
        found: found.includes(at),
        in: found.includes(at)
          ? [
              { reading: 0, lines: [at] },
              { reading: 1, lines: [at] },
            ]
          : [],
        searched: 4,
      })),
      ...extra,
    },
  }
}
const large = imageOf("eng-16px-4.5-dark-serif")
const small = imageOf("jpn-8px-2-light-sans-serif")
const text = [
  textRecord(large, reply(large, [0, 1, 2, 3, 4, 5, 6, 7, 8, 12])),
  textRecord(
    small,
    reply(small, [0, 1, 11], { not_run: [{ engine: "tesseract", reason: "no_background", image: "foreground" }] }),
  ),
]

const data = {
  parts: ["pngsuite", "drawn", "text"],
  versions: { python: "3.14.6", pillow: "12.3.0", browser: "159.0.8154.6" },
  corpus: { pngsuite: REVISION },
  pngsuite,
  drawn,
  text,
}
const report = reportText(data)
/** The text from a heading to the next one; a heading with a count is given with it. */
const sectionOf = (heading) => report.split(`\n## ${heading}\n`)[1].split("\n## ")[0]
const linesOf = (body) => body.split("\n").filter((line) => line !== "")

describe("reportText", () => {
  test("opens with the title and the versions, the corpus's revision and what was compared", () => {
    expect(report.startsWith("# The image tool against an independent reader\n")).toBe(true)
    expect(report).toContain("- Python 3.14.6, Pillow 12.3.0\n")
    expect(report).toContain("- Chromium 159.0.8154.6\n")
    expect(report).toContain("- OCR: tesseract 5.5.2\n")
    expect(report).toContain("- Compared: PngSuite 6f79aaacd121: 4 files, the tool against the reader\n")
    expect(report).toContain("- Compared: drawn images: 3, each held three ways")
    expect(report).toContain(
      "- Compared: images of text: 2, each looked for with its ten strings and their ten changed ones",
    )
  })

  test("counts the files of PngSuite by who read them, and gives the table by measure", () => {
    const body = sectionOf("The measures on PngSuite")
    expect(body).toContain(
      "- Files: 4; both read: 2; the tool alone refuses: 1\n- The reader alone refuses: 0; both refuse: 1\n",
    )
    expect(body).toContain(
      "| Measure | Compared | Agree | Differ | Not compared |\n| --- | --- | --- | --- | --- |\n| size | 2 | 2 | 0 | 0 |",
    )
    expect(body).toContain("| alpha | 2 | 1 | 1 | 0 |")
    expect(body).toContain("| contrast | 1 | 1 | 0 | 1 |")
  })

  test("gives the table of the drawn images by form, with a row for all, and the table by measure", () => {
    const body = sectionOf("The measures on the drawn images")
    expect(body).toContain("- Images: 3; refused by a side (see the list): 1")
    expect(body).toContain(
      "| Form | Images | The tool differs from what was drawn | The reader differs from what was drawn | The tool differs from the reader |",
    )
    expect(body).toContain("| rgb8 | 2 | 1 | 0 | 1 |")
    expect(body).toContain("| grey8 | 1 | 0 | 0 | 0 |")
    expect(body).toContain("| all | 3 | 1 | 0 | 1 |")
    expect(body).toContain("| size | 3 | 2 | 1 | 0 |")
  })

  test("gives a table of the strings found for each language, a row for each size and a column for each ratio", () => {
    const body = sectionOf("Strings found, by size and contrast")
    expect(body).toContain("### English (eng)")
    expect(body).toContain("### Japanese (jpn)")
    const rows = linesOf(body).filter((line) => line.startsWith("| "))
    expect(rows[0]).toBe(
      "| Size | Ratio 21 | Ratio 4.5 | Ratio 2 | Ratio 1.5 | Ratio 1.1 | Ratio 1.05 | Ratio 1.02 | Ratio 1.01 |",
    )
    expect(rows.find((row) => row.startsWith("| 16 px"))).toBe("| 16 px | - | 9/10 | - | - | - | - | - | - |")
    expect(rows.filter((row) => row.startsWith("| 8 px"))[1]).toBe("| 8 px | - | - | 2/10 | - | - | - | - | - |")
    expect(body).toContain("- serif: 9 of 10 (90%")
    expect(body).toContain("- dark on light: 9 of 10 (90%")
    expect(body).toContain("- All: 2 of 10 (20%")
  })

  test("gives the same for the changed strings, with the share of all of them for each language", () => {
    const body = sectionOf("Strings found that are not there")
    expect(body).toContain("| 16 px | - | 1/10 | - | - | - | - | - | - |")
    expect(body).toContain("| 8 px | - | - | 1/10 | - | - | - | - | - |")
    expect(body).toContain("- All: 1 of 10 (10%")
    expect(body).toContain("- light on dark: 1 of 10 (10%")
  })

  test("gives for each language the readings that hold a string, with the drawn and the changed strings each holds", () => {
    const body = sectionOf("The readings that hold a string")
    expect(body).toContain("### English (eng)")
    expect(body).toContain(
      [
        "| Reading | Drawn strings held | Changed strings held |",
        "| --- | --- | --- |",
        "| original/3 | 9 of 10 | 1 of 10 |",
        "| original/11 | 9 of 10 | 1 of 10 |",
        "| foreground/3 | 0 of 10 | 0 of 10 |",
        "| foreground/11 | 0 of 10 | 0 of 10 |",
      ].join("\n"),
    )
    expect(body).toContain("| original/11 | 2 of 10 | 1 of 10 |")
  })

  test("gives for the drawn strings of a language a row for each ratio by which image's readings hold them", () => {
    const body = sectionOf("The readings that hold a string")
    expect(body).toContain(
      [
        "| Ratio | Looked for | Held by a reading of the original alone | By a reading of the foreground alone | By both | By neither |",
        "| --- | --- | --- | --- | --- | --- |",
        "| 21 | 0 | 0 | 0 | 0 | 0 |",
        "| 4.5 | 10 | 9 | 0 | 0 | 1 |",
      ].join("\n"),
    )
    expect(body).toContain("| 2 | 10 | 2 | 0 | 0 | 8 |")
  })

  test("counts the found strings by how many readings hold them", () => {
    expect(sectionOf("How many readings hold a string that was found").trim()).toBe(
      [
        "| Strings | 2 of 4 |",
        "| --- | --- |",
        "| eng drawn | 9 |",
        "| eng changed | 1 |",
        "| jpn drawn | 2 |",
        "| jpn changed | 1 |",
      ].join("\n"),
    )
  })

  test("lists each measure that differs, with both values and whose they are", () => {
    const lines = linesOf(sectionOf("Measures that differ (3)"))
    expect(lines[0]).toBe(
      "- pngsuite tbbn0g04.png alpha: the tool says min 0, max 255, 464 not opaque; the reader says min 255, max 255, 0 not opaque",
    )
    expect(lines).toContain("- drawn rgb8-tie size: the tool says 8x4; what was drawn says 4x4")
    expect(lines).toContain("- drawn rgb8-tie size: the tool says 8x4; the reader says 8x8")
  })

  test("lists the files one side alone refused, with what each said", () => {
    const lines = linesOf(sectionOf("Refused by one side alone (2)"))
    expect(lines[0]).toBe(
      "- pngsuite xcsn0g01.png: the tool alone refuses: invalid_argument: bad checksum; the reader read it as 1, 32x32",
    )
    expect(lines[1]).toBe("- drawn grey8-bare: the reader alone refuses: OSError: z; the tool read it as png, 8x8")
  })

  test("lists a changed string that was found, with the string drawn, the readings that hold it and what became of the drawn one", () => {
    const lines = linesOf(sectionOf("Strings found that are not there (2)"))
    expect(lines[0]).toBe(
      `- eng 16 px, ratio 4.5 (${large.ratio}), dark on light, serif: drawn "Free shipping over 50 dollars", found "Free shipping over 60 dollars" in 2 of 4 readings (original/3, original/11); the drawn string was found in 2 of 4 readings`,
    )
    expect(lines).toHaveLength(2)
  })

  test("says when the drawn string was not found in the image where its changed string was", () => {
    const only = textRecord(large, reply(large, [10]))
    const alone = reportText({ ...data, text: [only] })
    expect(alone).toContain(
      'found "Save charges" in 2 of 4 readings (original/3, original/11); the drawn string was not found in 4 readings',
    )
  })

  test("lists a drawn string that was not found at 16 pixels and a ratio of 4.5 or more, and none that is small", () => {
    const lines = linesOf(sectionOf("Strings not found though large and clear (1)"))
    expect(lines).toEqual([
      `- eng 16 px, ratio 4.5 (${large.ratio}), dark on light, serif: "Privacy settings updated" not found in 4 readings`,
    ])
  })

  test("lists the images with something that did not run", () => {
    const lines = linesOf(sectionOf("Not run (1)"))
    expect(lines).toEqual([
      `- jpn 8 px, ratio 2 (${small.ratio}), light on dark, sans-serif: not run: no_background tesseract on foreground`,
    ])
  })

  test("says None. under a heading with no line, and says a part that was left out", () => {
    const empty = reportText({ ...data, parts: ["drawn"], drawn: [drawn[0]], pngsuite: undefined, text: undefined })
    expect(empty).toContain("## Measures that differ (0)\n\nNone.")
    expect(empty).toContain("## Not run (0)\n\nNone.")
    expect(empty).toContain("## The measures on PngSuite\n\nLeft out with `--part`.")
    expect(empty).toContain("## Strings found, by size and contrast\n\nLeft out with `--part`.")
  })
})
