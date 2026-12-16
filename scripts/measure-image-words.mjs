import { findOf } from "./measure-image-grid.mjs"

/** The three answers for a string looked for. */
export const FOUND = { found: "found", notFound: "not_found", notRun: "not_run" }
/** The reasons a program or a language was not there, which leave a string unread however the tool counted it. */
const MISSING = ["engine_missing", "language_missing"]

/** What a string's answer is: found, not found, or not run where no reading ran or an engine or a language is missing. */
function answerOf(entry, notRun) {
  if (entry.found === true) return FOUND.found
  if (entry.found === null) return FOUND.notRun
  return notRun.some((one) => MISSING.includes(one.reason)) ? FOUND.notRun : FOUND.notFound
}

/** The strings of an image with the answer for each: `text`, whether it is a `changed` one, and the `drawn` one it comes from. */
function stringsOf(image, find, notRun) {
  const asked = findOf(image)
  if (find.length !== asked.length || find.some((entry, at) => entry.text !== asked[at]))
    throw new Error(`the tool answered other strings than ${image.id} asked for`)
  const count = image.drawn.length
  return find.map((entry, at) => ({
    text: entry.text,
    changed: at >= count,
    drawn: image.drawn[at % count],
    answer: answerOf(entry, notRun),
    in: entry.in,
    searched: entry.searched,
  }))
}

/** The record of an image of text from the tool's reply (`{ result }` or `{ error }`), with every string's answer. */
export function textRecord(image, reply) {
  const { id, language, size, target, direction, family, grey, ratio } = image
  const cell = { id, language, size, target, direction, family, grey, ratio }
  if (reply.error !== undefined) {
    const error = `${reply.error.code}: ${reply.error.message}`
    const strings = findOf(image).map((text, at) => ({
      ...{ text, changed: at >= image.drawn.length, drawn: image.drawn[at % image.drawn.length] },
      ...{ answer: FOUND.notRun, in: [], searched: 0 },
    }))
    return { ...cell, error, readings: [], failed: [], not_run: [], strings }
  }
  const { readings, failed, not_run: notRun, find } = reply.result
  return {
    ...cell,
    readings: readings.map(({ engine, version, image: read, mode }) => ({ engine, version, image: read, mode })),
    failed,
    not_run: notRun,
    strings: stringsOf(image, find, notRun),
  }
}

/** Whether a record of an image of text has anything that did not run: a call, a reading, a string. */
export const hasNotRun = (record) =>
  record.error !== undefined ||
  record.failed.length > 0 ||
  record.not_run.length > 0 ||
  record.strings.some((one) => one.answer === FOUND.notRun)
