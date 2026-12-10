import { afterEach, describe, expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../engine/engine.testing"
import { fakeOcr, printFixture } from "./ocr/ocr.testing"
import { fixtureBytes } from "./file.testing"
import {
  BLANK,
  callText,
  contextOf,
  fakeTesseract,
  printsJson,
  restoreBudget,
  textSetup,
  useBudgetTimes,
} from "./read.text.testing"
import { TEXT_NOTE } from "./schemas"

afterEach(async () => {
  restoreBudget()
  await removeTempDirs()
})

/** The Tesseract fixture every run of a fake prints unless a test says another. */
const ONE_LINE = printFixture("words-one-line.tsv")

/** The command of a run that outlives any time it is given. */
const SLEEP = "exec sleep 30"

/** Every run of the fake Tesseract prints one line, except those `patch` gives. */
function runsWith(patch: Record<string, string>): Record<string, string> {
  return {
    "original-3": ONE_LINE,
    "original-11": ONE_LINE,
    "foreground-3": ONE_LINE,
    "foreground-11": ONE_LINE,
    ...patch,
  }
}

describe("a run that fails", () => {
  test("by an exit of 1 is in failed with the last line it printed, and the other runs are readings", async () => {
    const fake = await fakeTesseract(
      runsWith({ "original-11": `echo "first" >&2; echo "Could not start." >&2; exit 1` }),
    )
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.failed).toEqual([
      { engine: "tesseract", image: "original", mode: 11, reason: "exit", detail: "Could not start." },
    ])
    expect(result.readings?.map(({ image, mode }) => [image, mode])).toEqual([
      ["original", 3],
      ["foreground", 3],
      ["foreground", 11],
    ])
    expect(result.not_run).toEqual([])
  })

  test("by output that is no TSV is `output`", async () => {
    const fake = await fakeTesseract(runsWith({ "foreground-3": "echo not tsv" }))
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.failed).toEqual([
      {
        engine: "tesseract",
        image: "foreground",
        mode: 3,
        reason: "output",
        detail: "The output does not begin with the header of the TSV format.",
      },
    ])
    expect(result.readings).toHaveLength(3)
  })

  test("past its time is `time_limit`", async () => {
    const fake = await fakeTesseract(runsWith({ "original-3": SLEEP }))
    useBudgetTimes([0, 299_700, 0])
    const started = Date.now()
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.failed).toEqual([{ engine: "tesseract", image: "original", mode: 3, reason: "time_limit" }])
    expect(result.readings).toHaveLength(3)
    expect(Date.now() - started).toBeLessThan(10_000)
  })

  test("by printing nothing it found is a reading with no line, and in neither failed nor not_run", async () => {
    const fake = await fakeTesseract(runsWith({ "original-3": BLANK }))
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.readings?.[0]).toMatchObject({ image: "original", mode: 3, lines: [] })
    expect(result.failed).toEqual([])
    expect(result.not_run).toEqual([])
  })
})

describe("the program of ocr_program", () => {
  const LINES = {
    name: "Fake OCR",
    lines: [{ text: "From the program", confidence: 0.5, box: { x: 1, y: 2, width: 3, height: 4 } }],
  }

  test("reads the original and then the foreground, and gives its own name", async () => {
    const fake = await fakeTesseract(runsWith({}))
    const reader = await fakeOcr("reader", printsJson(LINES))
    const result = await callText(contextOf(await textSetup(fake.env), { ocr_program: [reader.path] }))
    expect(result.readings).toHaveLength(6)
    expect(result.readings?.slice(4)).toEqual([
      { engine: "program", name: "Fake OCR", image: "original", lines: LINES.lines },
      { engine: "program", name: "Fake OCR", image: "foreground", lines: LINES.lines },
    ])
    expect(result.readings?.[0]).toMatchObject({ engine: "tesseract", version: "5.5.2" })
    expect("name" in result.readings![0]!).toBe(false)
  })

  test("that is not there is one engine_missing entry, and Tesseract's readings are still there", async () => {
    const fake = await fakeTesseract(runsWith({}))
    const ctx = contextOf(await textSetup(fake.env), { ocr_program: ["/nowhere/reader"] })
    const result = await callText(ctx)
    expect(result.readings).toHaveLength(4)
    expect(result.not_run).toHaveLength(1)
    expect(result.not_run[0]).toMatchObject({ engine: "program", reason: "engine_missing" })
    expect(typeof result.not_run[0]?.detail).toBe("string")
    expect(result.failed).toEqual([])
  })

  test("whose reply is no JSON is failed as `output`, for each image", async () => {
    const fake = await fakeTesseract(runsWith({}))
    const reader = await fakeOcr("reader", "echo not json")
    const result = await callText(contextOf(await textSetup(fake.env), { ocr_program: [reader.path] }))
    expect(result.failed).toEqual([
      { engine: "program", image: "original", reason: "output", detail: "The output is not JSON." },
      { engine: "program", image: "foreground", reason: "output", detail: "The output is not JSON." },
    ])
    expect(result.readings).toHaveLength(4)
  })

  test("is run alone when Tesseract is missing", async () => {
    const reader = await fakeOcr("reader", printsJson(LINES))
    const result = await callText(contextOf(await textSetup(reader.env), { ocr_program: [reader.path] }))
    expect(result.readings?.map(({ engine, image }) => [engine, image])).toEqual([
      ["program", "original"],
      ["program", "foreground"],
    ])
    expect(result.not_run).toEqual([expect.objectContaining({ engine: "tesseract", reason: "engine_missing" })])
  })
})

describe("the call's time", () => {
  test("spent after the second run leaves the runs after it not_run with `time_limit`, each with its engine, image and mode", async () => {
    const fake = await fakeTesseract(runsWith({}))
    const reader = await fakeOcr("reader", printsJson({ lines: [] }))
    useBudgetTimes([0, 0, 0, 300_000])
    const result = await callText(contextOf(await textSetup(fake.env), { ocr_program: [reader.path] }))
    expect(result.readings?.map(({ image, mode }) => [image, mode])).toEqual([
      ["original", 3],
      ["original", 11],
    ])
    expect(result.not_run).toEqual([
      { engine: "tesseract", image: "foreground", mode: 3, reason: "time_limit" },
      { engine: "tesseract", image: "foreground", mode: 11, reason: "time_limit" },
      { engine: "program", image: "original", reason: "time_limit" },
      { engine: "program", image: "foreground", reason: "time_limit" },
    ])
    expect(await reader.calls()).toEqual([])
  })

  test("with a millisecond left still starts a run, which gets that millisecond and fails as `time_limit`", async () => {
    const sleeping = { "original-3": SLEEP, "original-11": SLEEP, "foreground-3": SLEEP, "foreground-11": SLEEP }
    const fake = await fakeTesseract(sleeping)
    useBudgetTimes([0, 299_999])
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.not_run).toEqual([])
    expect(result.failed?.map(({ image, mode, reason }) => [image, mode, reason])).toEqual([
      ["original", 3, "time_limit"],
      ["original", 11, "time_limit"],
      ["foreground", 3, "time_limit"],
      ["foreground", 11, "time_limit"],
    ])
  })
})

describe("an image of another type", () => {
  test("gives its type and size, not_png, and nothing looked for, and no engine is asked", async () => {
    const fake = await fakeTesseract(runsWith({}))
    const setup = await textSetup(fake.env)
    await writeFile(join(setup.cwd, "photo.jpg"), fixtureBytes("jpeg-pillow-13x7.jpg"))
    const result = await callText(contextOf(setup), { path: "photo.jpg", find: ["hello"] })
    expect(result).toEqual({
      report_version: 1,
      path: join(setup.cwd, "photo.jpg"),
      type: "jpeg",
      width: 13,
      height: 7,
      languages: ["eng"],
      readings: [],
      failed: [],
      not_run: [{ reason: "not_png" }],
      find: [{ text: "hello", found: null, in: [], searched: 0 }],
      note: TEXT_NOTE,
    })
    expect(await fake.calls()).toEqual([])
  })

  test("an ICO gives how many images it holds", async () => {
    const fake = await fakeTesseract()
    const setup = await textSetup(fake.env)
    await writeFile(join(setup.cwd, "icon.ico"), fixtureBytes("ico-pillow-png-16-32-48.ico"))
    const result = await callText(contextOf(setup), { path: "icon.ico" })
    expect(result).toMatchObject({ type: "ico", width: 48, height: 48, images: 3 })
    expect(result.not_run).toEqual([{ reason: "not_png" }])
  })
})
