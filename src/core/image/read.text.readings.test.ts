import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { fakeOcr, printFixture } from "./ocr/ocr.testing"
import { callText, contextOf, fakeTesseract, printsJson, textSetup } from "./read.text.testing"
import { TEXT_NOTE } from "./schemas"

afterEach(removeTempDirs)

/** What each run of the fake Tesseract prints: a different fixture for each image and mode. */
const RUNS = {
  "original-3": printFixture("two-lines.tsv"),
  "original-11": printFixture("sparse-three-lines.tsv"),
  "foreground-3": printFixture("words-one-line.tsv"),
  "foreground-11": printFixture("japanese.tsv"),
}

describe("the readings of a text call", () => {
  test("are Tesseract's four, in the order of the original in both modes and then the foreground in both", async () => {
    const fake = await fakeTesseract(RUNS)
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.readings?.map(({ engine, version, image, mode }) => ({ engine, version, image, mode }))).toEqual([
      { engine: "tesseract", version: "5.5.2", image: "original", mode: 3 },
      { engine: "tesseract", version: "5.5.2", image: "original", mode: 11 },
      { engine: "tesseract", version: "5.5.2", image: "foreground", mode: 3 },
      { engine: "tesseract", version: "5.5.2", image: "foreground", mode: 11 },
    ])
    expect(result.readings?.map(({ lines }) => lines.map(({ text }) => text))).toEqual([
      ["Quarterly report for the team", "Numbers are up 12 percent since March"],
      ["Quarterly report for the team", "Numbers are up 12 percent since March", "draft do not share"],
      ["Hello World 123"],
      ["売上 ダッ シュ ボー ド 2026"],
    ])
  })

  test("give each line its box and confidence as Tesseract's reader does", async () => {
    const fake = await fakeTesseract({ "original-3": printFixture("words-one-line.tsv") })
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.readings?.[0]?.lines).toEqual([
      { text: "Hello World 123", box: { x: 350, y: 288, width: 502, height: 53 }, confidence: 0.96 },
    ])
  })

  test("leave nothing in failed, nothing in not_run and carry the note, the type and the size", async () => {
    const fake = await fakeTesseract(RUNS)
    const setup = await textSetup(fake.env)
    const result = await callText(contextOf(setup))
    expect(result).toMatchObject({ type: "png", width: 200, height: 100, failed: [], not_run: [], note: TEXT_NOTE })
    expect(result.stored).toEqual({ bit_depth: 8, color: "rgba", interlaced: false })
    expect(result.find).toEqual([])
  })

  test("have no counts, and none of what a measure gives", async () => {
    const fake = await fakeTesseract(RUNS)
    const result = await callText(contextOf(await textSetup(fake.env)))
    for (const key of ["counts", "colors", "background", "foreground", "regions", "sampling", "alpha", "cut"]) {
      expect(key in result).toBe(false)
    }
  })

  test("of a blank image is a reading with no line, which is neither failed nor not run", async () => {
    const fake = await fakeTesseract()
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.readings).toHaveLength(4)
    expect(result.readings?.every(({ lines }) => lines.length === 0)).toBe(true)
    expect(result.failed).toEqual([])
    expect(result.not_run).toEqual([])
  })
})

describe("the languages of a text call", () => {
  /** The `-l` argument of each run of the fake Tesseract. */
  async function languagesAsked(fake: Awaited<ReturnType<typeof fakeTesseract>>): Promise<string[]> {
    const calls = (await fake.calls()).filter((call) => call.args[0]?.endsWith(".png"))
    return calls.map((call) => call.args[call.args.indexOf("-l") + 1]!)
  }

  test("are eng by default, and reach Tesseract as -l eng", async () => {
    const fake = await fakeTesseract()
    const result = await callText(contextOf(await textSetup(fake.env)))
    expect(result.languages).toEqual(["eng"])
    expect(await languagesAsked(fake)).toEqual(["eng", "eng", "eng", "eng"])
  })

  test("are the ocr_languages setting's when one is set, joined by + for Tesseract", async () => {
    const fake = await fakeTesseract()
    const ctx = contextOf(await textSetup(fake.env), { ocr_languages: ["eng", "jpn"] })
    const result = await callText(ctx)
    expect(result.languages).toEqual(["eng", "jpn"])
    expect((await languagesAsked(fake))[0]).toBe("eng+jpn")
  })

  test("are the argument's over the setting's", async () => {
    const fake = await fakeTesseract()
    const ctx = contextOf(await textSetup(fake.env), { ocr_languages: ["eng"] })
    const result = await callText(ctx, { languages: ["jpn", "osd"] })
    expect(result.languages).toEqual(["jpn", "osd"])
    expect(new Set(await languagesAsked(fake))).toEqual(new Set(["jpn+osd"]))
  })

  test("with no data make one language_missing entry that names them, and no run of Tesseract", async () => {
    const fake = await fakeTesseract()
    const result = await callText(contextOf(await textSetup(fake.env)), { languages: ["zzz", "eng", "yyy"] })
    expect(result.not_run).toEqual([{ engine: "tesseract", reason: "language_missing", detail: "zzz, yyy" }])
    expect(result.readings).toEqual([])
    expect(await languagesAsked(fake)).toEqual([])
  })

  test("with no data leave the program to run", async () => {
    const fake = await fakeTesseract()
    const reader = await fakeOcr("reader", printsJson({ name: "Fake OCR", lines: [{ text: "from the program" }] }))
    const ctx = contextOf(await textSetup(fake.env), { ocr_program: [reader.path] })
    const result = await callText(ctx, { languages: ["zzz"] })
    expect(result.not_run).toEqual([{ engine: "tesseract", reason: "language_missing", detail: "zzz" }])
    expect(result.readings?.map(({ engine }) => engine)).toEqual(["program", "program"])
  })
})

describe("the program of tesseract_path", () => {
  test("is the one run, and not the tesseract on PATH", async () => {
    const onPath = await fakeTesseract({}, "tesseract")
    const named = await fakeTesseract(RUNS, "my-tesseract")
    const ctx = contextOf(await textSetup(onPath.env), { tesseract_path: [named.path] })
    const result = await callText(ctx)
    expect(result.readings).toHaveLength(4)
    expect(result.readings?.[0]?.lines).toHaveLength(2)
    expect(await onPath.calls()).toEqual([])
    expect((await named.calls()).length).toBeGreaterThan(0)
  })
})
