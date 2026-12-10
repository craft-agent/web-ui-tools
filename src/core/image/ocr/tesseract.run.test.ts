import { afterEach, describe, expect, test } from "bun:test"
import { isAbortError } from "../../errors"
import { fakeOcr, failure, fixture, printFixture, removeTempDirs, STRAY_VARIABLE, tempDir } from "./ocr.testing"
import { parseTsv } from "./tsv"
import { runTesseract, type TesseractEngine } from "./tesseract"
import type { OcrRunOptions } from "./run"

afterEach(removeTempDirs)

const IMAGE = "/scratch/original.png"
const ENGINE_FACTS = { version: "5.5.2", languages: ["eng", "jpn"] } as const

/** The engine that is the fake program at `program`. */
function engineOf(program: string): TesseractEngine {
  return { program, ...ENGINE_FACTS }
}

/** The options of a run in a scratch directory the test made, in an environment that holds a stray variable. */
async function optionsOf(env: Record<string, string>, patch: Partial<OcrRunOptions> = {}): Promise<OcrRunOptions> {
  return { env, dir: await tempDir(), timeoutMs: 20_000, ...patch }
}

describe("runTesseract calls the program", () => {
  test("with exactly the arguments of a run, the image as it was given", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    await runTesseract(engineOf(fake.path), IMAGE, 11, ["eng", "jpn"], await optionsOf(fake.env))
    expect((await fake.calls()).map((call) => call.args)).toEqual([
      [IMAGE, "stdout", "--psm", "11", "-l", "eng+jpn", "tsv"],
    ])
  })

  test("in the scratch directory", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    const options = await optionsOf(fake.env)
    await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], options)
    expect((await fake.calls())[0]?.cwd).toBe(options.dir)
  })

  test("with its threads held to one and nothing of the environment but what a program is given", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))
    const [call] = await fake.calls()
    expect(call?.env).toEqual({
      PATH: fake.env.PATH,
      HOME: fake.env.HOME,
      NO_COLOR: "1",
      TERM: "dumb",
      OMP_THREAD_LIMIT: "1",
    })
    expect(call?.env[STRAY_VARIABLE]).toBeUndefined()
  })

  test("with TESSDATA_PREFIX passed through when the environment has it", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    const env = { ...fake.env, TESSDATA_PREFIX: "/opt/tessdata" }
    await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(env))
    const [call] = await fake.calls()
    expect(call?.env.TESSDATA_PREFIX).toBe("/opt/tessdata")
    expect(call?.env[STRAY_VARIABLE]).toBeUndefined()
  })

  test("by the program's name, found on the PATH of the environment, when that is the engine's program", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    const run = await runTesseract(engineOf("tesseract"), IMAGE, 3, ["eng"], await optionsOf(fake.env))
    expect(run).toHaveProperty("lines")
  })
})

describe("runTesseract tells how the run went", () => {
  test("a run that prints TSV gives its lines", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    const run = await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))
    expect(run).toEqual({ lines: parseTsv(await fixture("words-one-line.tsv")) })
    expect(run).toEqual({
      lines: [{ text: "Hello World 123", box: { x: 350, y: 288, width: 502, height: 53 }, confidence: 0.96 }],
    })
  })

  test("a run that prints nothing it found gives no line", async () => {
    const fake = await fakeOcr("tesseract", printFixture("blank.tsv"))
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))).toEqual({ lines: [] })
  })

  test("text on standard error from a run that exits 0 is a reading, not a failure", async () => {
    const fake = await fakeOcr(
      "tesseract",
      `echo "Estimating resolution as 655" >&2\n${printFixture("words-one-line.tsv")}`,
    )
    const run = await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))
    expect(run).toHaveProperty("lines")
  })

  test("an exit other than 0 is `exit`, with the last line of standard error", async () => {
    const fake = await fakeOcr(
      "tesseract",
      `echo "Failed loading language 'zzz'" >&2\necho "Could not initialize tesseract." >&2\nexit 1`,
    )
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["zzz"], await optionsOf(fake.env))).toEqual({
      failure: "exit",
      detail: "Could not initialize tesseract.",
    })
  })

  test("an exit with nothing on standard error takes the last line of standard output", async () => {
    const fake = await fakeOcr("tesseract", `echo "first"\necho "second"\nexit 2`)
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))).toEqual({
      failure: "exit",
      detail: "second",
    })
  })

  test("an exit that printed nothing has no detail", async () => {
    const fake = await fakeOcr("tesseract", "exit 1")
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))).toEqual({
      failure: "exit",
    })
  })

  test("a detail is cut to 200 characters", async () => {
    const fake = await fakeOcr("tesseract", `echo "${"x".repeat(500)}" >&2\nexit 1`)
    const run = await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))
    expect("detail" in run && Array.from(run.detail ?? "")).toHaveLength(200)
  })

  test("an end by a signal is `exit`", async () => {
    const fake = await fakeOcr("tesseract", "kill -9 $$")
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))).toEqual({
      failure: "exit",
    })
  })

  test("a run past its time is `time_limit`", async () => {
    const fake = await fakeOcr("tesseract", "exec sleep 30")
    const started = Date.now()
    const run = await runTesseract(
      engineOf(fake.path),
      IMAGE,
      3,
      ["eng"],
      await optionsOf(fake.env, { timeoutMs: 300 }),
    )
    expect(run).toEqual({ failure: "time_limit" })
    expect(Date.now() - started).toBeLessThan(10_000)
  })

  test("a run that prints past the output limit is `output_limit`", async () => {
    const fake = await fakeOcr("tesseract", "exec yes x")
    const run = await runTesseract(
      engineOf(fake.path),
      IMAGE,
      3,
      ["eng"],
      await optionsOf(fake.env, { maxOutputBytes: 1000 }),
    )
    expect(run).toEqual({ failure: "output_limit" })
  })

  test("output that is no TSV is `output`, with a sentence on what is wrong", async () => {
    const fake = await fakeOcr("tesseract", "echo not tsv")
    expect(await runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], await optionsOf(fake.env))).toEqual({
      failure: "output",
      detail: "The output does not begin with the header of the TSV format.",
    })
  })

  test("a program that is not found is `missing`", async () => {
    const options = await optionsOf({ PATH: await tempDir() })
    const run = await runTesseract(engineOf("/nowhere/tesseract"), IMAGE, 3, ["eng"], options)
    expect(run).toEqual({ missing: "Tesseract was not found; is it installed and on PATH?" })
  })

  test("an abort is rethrown", async () => {
    const fake = await fakeOcr("tesseract", printFixture("words-one-line.tsv"))
    const options = await optionsOf(fake.env, { signal: AbortSignal.abort() })
    expect(isAbortError(await failure(runTesseract(engineOf(fake.path), IMAGE, 3, ["eng"], options)))).toBe(true)
  })
})
