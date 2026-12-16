import { describe, expect, test } from "bun:test"
import { findOf, gridImages } from "./measure-image-grid.mjs"
import { FOUND, hasNotRun, textRecord } from "./measure-image-words.mjs"

const image = gridImages().find((one) => one.id === "eng-12px-4.5-dark-sans-serif")

/** A result of the tool's `text` method for the image: the strings at `found` (by position) are found in two readings. */
function resultFor(found, extra = {}) {
  return {
    result: {
      readings: [
        { engine: "tesseract", version: "5.5.2", image: "original", mode: 3, lines: [] },
        { engine: "tesseract", version: "5.5.2", image: "foreground", mode: 11, lines: [] },
      ],
      failed: [],
      not_run: [],
      find: findOf(image).map((text, at) => ({
        text,
        found: found.includes(at),
        in: found.includes(at) ? [{ reading: 0, lines: [at] }] : [],
        searched: 2,
      })),
      ...extra,
    },
  }
}

describe("textRecord", () => {
  test("keeps the cell of the grid and the ratio the image really has", () => {
    const record = textRecord(image, resultFor([]))
    expect(record).toMatchObject({
      id: image.id,
      language: "eng",
      size: 12,
      target: 4.5,
      direction: "dark",
      family: "sans-serif",
    })
    expect(record.ratio).toBe(image.ratio)
    expect(record.readings.map((one) => `${one.engine} ${one.version} ${one.image} ${one.mode}`)).toEqual([
      "tesseract 5.5.2 original 3",
      "tesseract 5.5.2 foreground 11",
    ])
  })

  test("answers found, or not found, for each of the twenty strings, and marks the changed ones with their drawn string", () => {
    const record = textRecord(image, resultFor([0, 3, 12]))
    expect(record.strings).toHaveLength(20)
    expect(record.strings.map((one) => one.answer).filter((one) => one === FOUND.found)).toHaveLength(3)
    expect(record.strings[0]).toMatchObject({ text: "Save changes", changed: false, answer: FOUND.found, searched: 2 })
    expect(record.strings[10]).toMatchObject({
      text: "Save charges",
      changed: true,
      drawn: "Save changes",
      answer: FOUND.notFound,
    })
    expect(record.strings[12]).toMatchObject({
      changed: true,
      drawn: "Free shipping over 50 dollars",
      answer: FOUND.found,
    })
    expect(record.strings[12].in).toEqual([{ reading: 0, lines: [12] }])
  })

  test("counts a string as not run where no reading ran", () => {
    const reply = resultFor([])
    for (const entry of reply.result.find) Object.assign(entry, { found: null, searched: 0 })
    expect(textRecord(image, reply).strings.every((one) => one.answer === FOUND.notRun)).toBe(true)
  })

  test("counts a string that was not found as not run where an engine or a language is missing", () => {
    for (const reason of ["engine_missing", "language_missing"]) {
      const record = textRecord(image, resultFor([], { not_run: [{ engine: "tesseract", reason }] }))
      expect(record.strings.every((one) => one.answer === FOUND.notRun)).toBe(true)
    }
    const found = textRecord(image, resultFor([1], { not_run: [{ reason: "language_missing" }] }))
    expect(found.strings[1].answer).toBe(FOUND.found)
  })

  test("does not count a string as not run for a reading that could not be made", () => {
    const record = textRecord(image, resultFor([], { not_run: [{ reason: "no_background", image: "foreground" }] }))
    expect(record.strings.every((one) => one.answer === FOUND.notFound)).toBe(true)
  })

  test("counts every string of a call that failed as not run, and keeps what it said", () => {
    const record = textRecord(image, { error: { code: "no_json", message: "it printed nothing" } })
    expect(record.error).toBe("no_json: it printed nothing")
    expect(record.strings).toHaveLength(20)
    expect(record.strings.every((one) => one.answer === FOUND.notRun)).toBe(true)
  })

  test("throws when the tool answered other strings than it was asked for", () => {
    const reply = resultFor([])
    reply.result.find[3].text = "other"
    expect(() => textRecord(image, reply)).toThrow(image.id)
  })
})

describe("hasNotRun", () => {
  test("is true for a call that failed, a reading that failed, a not_run entry or a string not run, and false otherwise", () => {
    expect(hasNotRun(textRecord(image, resultFor([])))).toBe(false)
    expect(hasNotRun(textRecord(image, { error: { code: "x", message: "y" } }))).toBe(true)
    expect(hasNotRun(textRecord(image, resultFor([], { failed: [{ reason: "exit" }] })))).toBe(true)
    expect(hasNotRun(textRecord(image, resultFor([], { not_run: [{ reason: "no_background" }] })))).toBe(true)
  })
})
