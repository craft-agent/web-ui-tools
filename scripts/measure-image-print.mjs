import { section } from "./measure-act-print.mjs"
import { shortRevision } from "./measure-corpora.mjs"
import { ANSWER, MEASURES, REFUSAL } from "./measure-image-compare.mjs"
import { DIRECTIONS, FAMILIES, LANGUAGE_NAMES, RATIOS, SIZES, languagesOf } from "./measure-image-grid.mjs"
import { readingName, readingsSections } from "./measure-image-readings.mjs"
import { WAYS } from "./measure-image-records.mjs"
import { FOUND, hasNotRun } from "./measure-image-words.mjs"
import { share, table } from "./measure-shared.mjs"

/** The parts of the measurement, in the order of the report. */
export const PARTS = ["pngsuite", "drawn", "text"]
/** What the report calls each direction of text. */
const DIRECTION_NAMES = { dark: "dark on light", light: "light on dark" }
/** The heads of the columns of a table by measure. */
const MEASURE_HEADERS = ["Measure", "Compared", "Agree", "Differ", "Not compared"]
/** The heads of the columns of the table by form of drawn image. */
const FORM_HEADERS = [
  ...["Form", "Images", "The tool differs from what was drawn", "The reader differs from what was drawn"],
  "The tool differs from the reader",
]
/** The smallest size, in pixels, and the lowest contrast ratio of a string that is large and clear. */
export const LARGE = { size: 16, ratio: 4.5 }
/** What a section says when its part was left out. */
const LEFT_OUT = "Left out with `--part`."

/** The answers of every record's `answers` list, in one list. */
const flat = (lists) => lists.filter((list) => list !== null).flat()

/** How many answers of a list have the answer. */
const count = (answers, answer) => answers.filter((one) => one.answer === answer).length

/** The table by measure for a list of answers: how many were compared, agreed, differed and were not compared. */
function measureTable(answers) {
  const rows = MEASURES.map((measure) => {
    const own = answers.filter((one) => one.measure === measure)
    const [agree, differ] = [count(own, ANSWER.agree), count(own, ANSWER.differ)]
    return [measure, agree + differ, agree, differ, count(own, ANSWER.notCompared)]
  })
  return table(MEASURE_HEADERS, rows)
}

/** Whether a list of answers has one that differs; no list (a refused file) has none. */
const anyDiffers = (answers) => answers !== null && count(answers, ANSWER.differ) > 0

/** The section on PngSuite: how many files each side read, and the table by measure. */
function pngsuiteSection(files) {
  const of = (refusal) => files.filter((file) => file.refusal === refusal).length
  const lines = [
    `- Files: ${files.length}; both read: ${of(null)}; the tool alone refuses: ${of(REFUSAL.tool)}`,
    `- The reader alone refuses: ${of(REFUSAL.reader)}; both refuse: ${of(REFUSAL.both)}`,
  ]
  return ["## The measures on PngSuite", "", ...lines, "", measureTable(flat(files.map((file) => file.answers)))].join(
    "\n",
  )
}

/** The table by form of drawn image, a row for each form and one for all. */
function formTable(images) {
  const forms = [...new Set(images.map((image) => image.form))]
  const row = (name, own) => [
    ...[name, own.length],
    ...Object.keys(WAYS).map((way) => own.filter((image) => anyDiffers(image.ways[way])).length),
  ]
  return table(FORM_HEADERS, [
    ...forms.map((form) =>
      row(
        form,
        images.filter((image) => image.form === form),
      ),
    ),
    row("all", images),
  ])
}

/** The section on the drawn images: the table by form, and the table by measure for the tool against what was drawn. */
function drawnSection(images) {
  const refused = images.filter((image) => image.refusal !== null).length
  return [
    "## The measures on the drawn images",
    "",
    `- Images: ${images.length}; refused by a side (see the list): ${refused}`,
    "",
    formTable(images),
    "",
    "The tool against what was drawn, by measure:",
    "",
    measureTable(flat(images.map((image) => image.ways.tool_drawn))),
  ].join("\n")
}

/** What a string of the grid is looked for in: a short text of its cell, for a list. */
function cellText(record) {
  const { language, size, target, ratio, direction, family } = record
  return `${language} ${size} px, ratio ${target} (${ratio}), ${DIRECTION_NAMES[direction]}, ${family}`
}

/** How many strings of the records were found and how many were looked for, for the ones that `keep` says. */
function foundOf(records, changed, keep) {
  const strings = records.filter(keep).flatMap((record) => record.strings.filter((one) => one.changed === changed))
  const ran = strings.filter((one) => one.answer !== FOUND.notRun)
  return [ran.filter((one) => one.answer === FOUND.found).length, ran.length]
}

/** A cell of a table by size and ratio: how many strings were found out of how many were looked for. */
function foundCell(records, changed, keep) {
  const [found, asked] = foundOf(records, changed, keep)
  return asked === 0 ? "-" : `${found}/${asked}`
}

/** The table of one language by size and contrast ratio, for the drawn strings or the changed ones. */
function gridTable(records, changed) {
  const rows = SIZES.map((size) => [
    `${size} px`,
    ...RATIOS.map((target) => foundCell(records, changed, (one) => one.size === size && one.target === target)),
  ])
  return table(["Size", ...RATIOS.map((ratio) => `Ratio ${ratio}`)], rows)
}

/** The share lines of one language: by typeface, by direction of the text, and all of the strings. */
function shareLines(records, changed) {
  const line = (name, keep) => `- ${name}: ${share(...foundOf(records, changed, keep))}`
  return [
    ...FAMILIES.map((family) => line(family, (one) => one.family === family)),
    ...DIRECTIONS.map((direction) => line(DIRECTION_NAMES[direction], (one) => one.direction === direction)),
    line("All", () => true),
  ]
}

/** The tables and the shares of every language, for the drawn strings or the changed ones. */
function languageBlocks(records, changed) {
  return languagesOf(records).flatMap((language) => {
    const own = records.filter((one) => one.language === language)
    const name = `${LANGUAGE_NAMES[language]} (${language})`
    return [`### ${name}`, "", gridTable(own, changed), "", ...shareLines(own, changed), ""]
  })
}

/** The two sections of strings found: those drawn, and those that are not there. */
function textSections(records) {
  const blocks = (changed) => (records.length === 0 ? [LEFT_OUT] : languageBlocks(records, changed))
  const head =
    "A cell is how many strings were found out of how many were looked for; a string that did not run is left out."
  return [
    ["## Strings found, by size and contrast", "", head, "", ...blocks(false)].join("\n").trimEnd(),
    ["## Strings found that are not there", "", head, "", ...blocks(true)].join("\n").trimEnd(),
  ]
}

/** The lines of every answer that differs, for the files of a set. */
function differLines(data) {
  const line = (set, file, [left, right], one) =>
    `- ${set} ${file} ${one.measure}: ${left} says ${one.left}; ${right} says ${one.right}`
  const differing = (answers) => (answers ?? []).filter((one) => one.answer === ANSWER.differ)
  return [
    ...(data.pngsuite ?? []).flatMap((file) =>
      differing(file.answers).map((one) => line("pngsuite", file.file, ["the tool", "the reader"], one)),
    ),
    ...(data.drawn ?? []).flatMap((image) =>
      Object.entries(WAYS).flatMap(([way, names]) =>
        differing(image.ways[way]).map((one) => line("drawn", image.name, names, one)),
      ),
    ),
  ]
}

/** What a side that read a file says of it. */
const readText = (side) =>
  side.type === undefined ? `${side.mode}, ${side.width}x${side.height}` : `${side.type}, ${side.width}x${side.height}`

/** The lines of the files that one side alone refused, with what each side said. */
function refusedLines(data) {
  const line = (set, name, record) => {
    const tool = record.refusal === REFUSAL.tool
    const [alone, other] = tool ? [record.tool, record.reader] : [record.reader, record.tool]
    const who = tool ? ["the tool", "the reader"] : ["the reader", "the tool"]
    return `- ${set} ${name}: ${who[0]} alone refuses: ${alone.refused}; ${who[1]} read it as ${readText(other)}`
  }
  const alone = (record) => record.refusal === REFUSAL.tool || record.refusal === REFUSAL.reader
  return [
    ...(data.pngsuite ?? []).filter(alone).map((file) => line("pngsuite", file.file, file)),
    ...(data.drawn ?? []).filter(alone).map((image) => line("drawn", image.name, image)),
  ]
}

/** What a record says of the string that was drawn where a changed one was found: whether it was found, and where. */
function drawnClause(record, changed) {
  const drawn = record.strings.find((one) => !one.changed && one.text === changed.drawn)
  if (drawn.answer === FOUND.notRun) return "the drawn string did not run"
  if (drawn.answer === FOUND.notFound) return `the drawn string was not found in ${drawn.searched} readings`
  return `the drawn string was found in ${drawn.in.length} of ${drawn.searched} readings`
}

/** The lines of every string found that is not there, with the readings that hold it and what became of the drawn one. */
function foundNotThereLines(records) {
  return records.flatMap((record) =>
    record.strings
      .filter((one) => one.changed && one.answer === FOUND.found)
      .map((one) => {
        const readings = one.in.map((entry) => readingName(record.readings[entry.reading])).join(", ")
        const found = `found "${one.text}" in ${one.in.length} of ${one.searched} readings (${readings})`
        return `- ${cellText(record)}: drawn "${one.drawn}", ${found}; ${drawnClause(record, one)}`
      }),
  )
}

/** The lines of every drawn string that was not found though it is large and clear. */
function largeNotFoundLines(records) {
  return records
    .filter((record) => record.size >= LARGE.size && record.target >= LARGE.ratio)
    .flatMap((record) =>
      record.strings
        .filter((one) => !one.changed && one.answer === FOUND.notFound)
        .map((one) => `- ${cellText(record)}: "${one.text}" not found in ${one.searched} readings`),
    )
}

/** What did not run for an image of text, as one text. */
function notRunText(record) {
  if (record.error !== undefined) return `the call failed: ${record.error}`
  const entry = (one) =>
    [one.reason, one.engine, one.image && `on ${one.image}`, one.detail && `(${one.detail})`].filter(Boolean).join(" ")
  const notRun = record.strings.filter((one) => one.answer === FOUND.notRun).length
  const parts = [
    ...record.not_run.map((one) => `not run: ${entry(one)}`),
    ...record.failed.map((one) => `failed: ${entry(one)}`),
    ...(notRun > 0 ? [`${notRun} strings not run`] : []),
  ]
  return parts.join("; ")
}

/** The header: what was run, with which versions, and how a color is written. */
function headerOf(data) {
  const { versions, parts } = data
  const readings = (data.text ?? []).flatMap((record) => record.readings)
  const tesseract = [...new Set(readings.map(({ engine, version }) => `${engine} ${version}`))]
  const compared = [
    ...(parts.includes("pngsuite")
      ? [
          `PngSuite ${shortRevision({ revision: data.corpus.pngsuite })}: ${data.pngsuite.length} files, the tool against the reader`,
        ]
      : []),
    ...(parts.includes("drawn")
      ? [
          `drawn images: ${data.drawn.length}, each held three ways: the tool and what was drawn, the reader and what was drawn, the tool and the reader`,
        ]
      : []),
    ...(parts.includes("text")
      ? [`images of text: ${data.text.length}, each looked for with its ten strings and their ten changed ones`]
      : []),
  ]
  return [
    "# The image tool against an independent reader",
    "",
    ...(versions.python ? [`- Python ${versions.python}, Pillow ${versions.pillow}`] : []),
    ...(versions.browser ? [`- Chromium ${versions.browser}`] : []),
    ...(parts.includes("text") ? [`- OCR: ${tesseract.length > 0 ? tesseract.join(", ") : "no reading ran"}`] : []),
    ...compared.map((text) => `- Compared: ${text}`),
    "- A color is written `#rrggbb@alpha`, with `xN` for the pixels that have exactly it",
  ].join("\n")
}

/**
 * The whole report from `data`: the `parts` that ran, the `versions` (`python`, `pillow` and `browser`, each only
 * when it was used), the `corpus` revisions, and the records of each part that ran: `pngsuite` (see `fileRecord`),
 * `drawn` (see `drawnRecord`) and `text` (see `textRecord`).
 */
export function reportText(data) {
  const ran = (part) => data.parts.includes(part)
  const texts = data.text ?? []
  const [strings, notThere] = textSections(texts)
  return [
    headerOf(data),
    ran("pngsuite") ? pngsuiteSection(data.pngsuite) : `## The measures on PngSuite\n\n${LEFT_OUT}`,
    ran("drawn") ? drawnSection(data.drawn) : `## The measures on the drawn images\n\n${LEFT_OUT}`,
    ...(ran("text")
      ? [strings, notThere, ...readingsSections(texts)]
      : [
          `## Strings found, by size and contrast\n\n${LEFT_OUT}`,
          `## Strings found that are not there\n\n${LEFT_OUT}`,
          `## The readings that hold a string\n\n${LEFT_OUT}`,
          `## How many readings hold a string that was found\n\n${LEFT_OUT}`,
        ]),
    section("Measures that differ", differLines(data)),
    section("Refused by one side alone", refusedLines(data)),
    section("Strings found that are not there", foundNotThereLines(texts)),
    section("Strings not found though large and clear", largeNotFoundLines(texts)),
    section(
      "Not run",
      texts.filter(hasNotRun).map((record) => `- ${cellText(record)}: ${notRunText(record)}`),
    ),
  ].join("\n\n")
}
