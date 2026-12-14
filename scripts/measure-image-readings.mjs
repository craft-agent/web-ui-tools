import { LANGUAGE_NAMES, RATIOS, languagesOf } from "./measure-image-grid.mjs"
import { FOUND } from "./measure-image-words.mjs"
import { table } from "./measure-shared.mjs"

/** The images a reading is of, in the order the report gives them. */
const READING_IMAGES = ["original", "foreground"]
/** The kinds of string: the drawn ones, and the changed ones that are not there. */
const KINDS = [
  { name: "drawn", changed: false },
  { name: "changed", changed: true },
]

/** What a reading is called, as the tool names it: its image and its mode, such as `foreground/11`. */
export const readingName = ({ image, mode }) => `${image}/${mode}`

/** The names of a record's readings that hold a string, from the string's `in`. */
const holders = (record, string) => string.in.map((entry) => readingName(record.readings[entry.reading]))

/** Whether a string was looked for: it ran. */
const ran = (string) => string.answer !== FOUND.notRun

/** The distinct readings of the records, in the order of the report: the original's first, then by mode. */
function readingsOf(records) {
  const found = new Map()
  for (const reading of records.flatMap((record) => record.readings)) found.set(readingName(reading), reading)
  const rank = (reading) => READING_IMAGES.indexOf(reading.image) + 1 || READING_IMAGES.length + 1
  return [...found.values()].sort((a, b) => rank(a) - rank(b) || a.mode - b.mode)
}

/** How many strings of a kind the reading holds, out of those looked for in the records where it ran: `n of m`. */
function heldCell(records, reading, changed) {
  const name = readingName(reading)
  const own = records.filter((record) => record.readings.some((one) => readingName(one) === name))
  const strings = own.flatMap((record) =>
    record.strings.filter((one) => one.changed === changed && ran(one)).map((one) => ({ record, one })),
  )
  const held = strings.filter(({ record, one }) => holders(record, one).includes(name)).length
  return `${held} of ${strings.length}`
}

/** The table of one language by reading: how many drawn and changed strings each holds. */
function readingTable(records) {
  const rows = readingsOf(records).map((reading) => [
    readingName(reading),
    ...KINDS.map(({ changed }) => heldCell(records, reading, changed)),
  ])
  return table(["Reading", "Drawn strings held", "Changed strings held"], rows)
}

/** The table of the drawn strings of one language by contrast ratio: which images' readings hold each string. */
function ratioTable(records) {
  const rows = RATIOS.map((target) => {
    const strings = records
      .filter((record) => record.target === target)
      .flatMap((record) => record.strings.filter((one) => !one.changed && ran(one)).map((one) => ({ record, one })))
    const held = ({ record, one }) =>
      READING_IMAGES.map((image) =>
        record.readings.some((reading, at) => reading.image === image && one.in.some((entry) => entry.reading === at)),
      )
    const count = (original, foreground) =>
      strings.filter((string) => held(string).join() === [original, foreground].join()).length
    return [target, strings.length, count(true, false), count(false, true), count(true, true), count(false, false)]
  })
  const heads = [
    "Ratio",
    "Looked for",
    "Held by a reading of the original alone",
    "By a reading of the foreground alone",
  ]
  return table([...heads, "By both", "By neither"], rows)
}

/** The section of the readings that hold a string: for each language, the table by reading and the table by ratio. */
function holdSection(records) {
  const blocks = languagesOf(records).flatMap((language) => {
    const own = records.filter((record) => record.language === language)
    return [`### ${LANGUAGE_NAMES[language]} (${language})`, "", readingTable(own), "", ratioTable(own), ""]
  })
  return ["## The readings that hold a string", "", ...blocks].join("\n").trimEnd()
}

/** The section of how many readings hold a string that was found: a row for each language and kind. */
function countSection(records) {
  const rows = languagesOf(records).flatMap((language) =>
    KINDS.map(({ name, changed }) => {
      const strings = records
        .filter((record) => record.language === language)
        .flatMap((record) => record.strings.filter((one) => one.changed === changed && one.answer === FOUND.found))
      return { label: `${language} ${name}`, counts: strings.map((one) => [one.in.length, one.searched]) }
    }),
  )
  const keys = [
    ...new Map(rows.flatMap((row) => row.counts).map(([held, of]) => [`${held} of ${of}`, [of, held]])).entries(),
  ]
    .sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1])
    .map(([key]) => key)
  const body = rows.map(({ label, counts }) => [
    label,
    ...keys.map((key) => counts.filter(([held, of]) => `${held} of ${of}` === key).length),
  ])
  return ["## How many readings hold a string that was found", "", table(["Strings", ...keys], body)].join("\n")
}

/** The two sections about readings: the table of what each reading holds, and how many readings hold a found string. */
export const readingsSections = (records) => [holdSection(records), countSection(records)]
