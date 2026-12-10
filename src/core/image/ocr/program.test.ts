import { afterEach, describe, expect, test } from "bun:test"
import { chmod, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { isAbortError } from "../../errors"
import { fakeOcr, failure, removeTempDirs, tempDir } from "./ocr.testing"
import { runOcrProgram } from "./program"
import type { OcrRunOptions } from "./run"

afterEach(removeTempDirs)

const IMAGE = "/scratch/original.png"

/** The shell command that prints `text` as it is. */
function prints(text: string): string {
  return `cat <<'END_OF_OUTPUT'\n${text}\nEND_OF_OUTPUT`
}

/** The shell command that prints `value` as JSON. */
function printsJson(value: unknown): string {
  return prints(JSON.stringify(value))
}

/** The options of a run in a scratch directory the test made. */
async function optionsOf(env: Record<string, string>, patch: Partial<OcrRunOptions> = {}): Promise<OcrRunOptions> {
  return { env, dir: await tempDir(), timeoutMs: 20_000, ...patch }
}

/** What a fake program that prints `body` gave for the image. */
async function readOf(body: string, patch: Partial<OcrRunOptions> = {}) {
  const fake = await fakeOcr("reader", body)
  return runOcrProgram(fake.path, IMAGE, await optionsOf(fake.env, patch))
}

describe("runOcrProgram calls the program", () => {
  test("with the image as its one argument, in the scratch directory", async () => {
    const fake = await fakeOcr("reader", printsJson({ lines: [] }))
    const options = await optionsOf(fake.env)
    await runOcrProgram(fake.path, IMAGE, options)
    const calls = await fake.calls()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.args).toEqual([IMAGE])
    expect(calls[0]?.cwd).toBe(options.dir)
  })

  test("with only the variables a program is given", async () => {
    const fake = await fakeOcr("reader", printsJson({ lines: [] }))
    const env = { ...fake.env, TESSDATA_PREFIX: "/opt/tessdata" }
    await runOcrProgram(fake.path, IMAGE, await optionsOf(env))
    expect((await fake.calls())[0]?.env).toEqual({
      PATH: fake.env.PATH,
      HOME: fake.env.HOME,
      NO_COLOR: "1",
      TERM: "dumb",
    })
  })

  test("by its name on the PATH of the environment when the setting gave a bare name", async () => {
    const fake = await fakeOcr("reader", printsJson({ lines: [] }))
    expect(await runOcrProgram("reader", IMAGE, await optionsOf(fake.env))).toEqual({ lines: [] })
  })
})

describe("runOcrProgram reads the JSON object a program prints", () => {
  test("its lines with their text, boxes and confidences", async () => {
    const run = await readOf(
      printsJson({
        lines: [
          { text: "Hello", box: { x: 1, y: 2, width: 30, height: 8 }, confidence: 0.5 },
          { text: "no box or confidence" },
        ],
      }),
    )
    expect(run).toEqual({
      lines: [
        { text: "Hello", box: { x: 1, y: 2, width: 30, height: 8 }, confidence: 0.5 },
        { text: "no box or confidence" },
      ],
    })
  })

  test("a confidence is kept to three decimals and a box is rounded to whole pixels", async () => {
    const run = await readOf(
      printsJson({ lines: [{ text: "a", box: { x: 0.4, y: 1.5, width: 10.49, height: 7.51 }, confidence: 0.87654 }] }),
    )
    expect(run).toEqual({ lines: [{ text: "a", box: { x: 0, y: 2, width: 10, height: 8 }, confidence: 0.877 }] })
  })

  test("the edges of a confidence and of a box are kept", async () => {
    const run = await readOf(
      printsJson({
        lines: [
          { text: "a", box: { x: 0, y: 0, width: 0, height: 0 }, confidence: 0 },
          { text: "b", confidence: 1 },
        ],
      }),
    )
    expect(run).toEqual({
      lines: [
        { text: "a", box: { x: 0, y: 0, width: 0, height: 0 }, confidence: 0 },
        { text: "b", confidence: 1 },
      ],
    })
  })

  test("the name the program gives itself, cut to 40 characters", async () => {
    expect(await readOf(printsJson({ name: "Vision", lines: [] }))).toEqual({ lines: [], name: "Vision" })
    const run = await readOf(printsJson({ name: "n".repeat(60), lines: [] }))
    expect("name" in run && Array.from(run.name ?? "")).toHaveLength(40)
  })

  test("other keys are ignored", async () => {
    const run = await readOf(printsJson({ version: 3, lines: [{ text: "a", language: "en", words: [] }] }))
    expect(run).toEqual({ lines: [{ text: "a" }] })
  })

  test("a line whose text is only white space is dropped, one with other text is kept as it is", async () => {
    const run = await readOf(printsJson({ lines: [{ text: "  \n\t" }, { text: " a b " }, { text: "" }] }))
    expect(run).toEqual({ lines: [{ text: " a b " }] })
  })

  test("no line is no text found", async () => {
    expect(await readOf(printsJson({ lines: [] }))).toEqual({ lines: [] })
  })

  test("text on standard error from a run that exits 0 is no failure", async () => {
    expect(await readOf(`echo "warming up" >&2\n${printsJson({ lines: [] })}`)).toEqual({ lines: [] })
  })
})

describe("runOcrProgram fails a run whose output it cannot read as `output`", () => {
  test.each([
    ["no output", "true"],
    ["text that is no JSON", prints("hello")],
    ["JSON that is no object", printsJson([{ text: "a" }])],
    ["an object with no lines", printsJson({ name: "x" })],
    ["lines that are no array", printsJson({ lines: "a" })],
    ["a line that is no object", printsJson({ lines: ["a"] })],
    ["a line with no text", printsJson({ lines: [{ box: { x: 0, y: 0, width: 1, height: 1 } }] })],
    ["a text that is no string", printsJson({ lines: [{ text: 3 }] })],
    ["a confidence above 1", printsJson({ lines: [{ text: "a", confidence: 1.5 }] })],
    ["a confidence below 0", printsJson({ lines: [{ text: "a", confidence: -0.1 }] })],
    ["a confidence that is no number", printsJson({ lines: [{ text: "a", confidence: "high" }] })],
    ["a box with a missing side", printsJson({ lines: [{ text: "a", box: { x: 0, y: 0, width: 1 } }] })],
    ["a box with a negative side", printsJson({ lines: [{ text: "a", box: { x: -1, y: 0, width: 1, height: 1 } }] })],
    ["a box that is no object", printsJson({ lines: [{ text: "a", box: [0, 0, 1, 1] }] })],
    ["a name that is no string", printsJson({ name: 3, lines: [] })],
  ])("%s", async (_name, body) => {
    const run = await readOf(body)
    expect(run).toMatchObject({ failure: "output" })
    expect("detail" in run && run.detail).toMatch(/^[A-Z].*\.$/)
  })

  test("a sentence says what is wrong", async () => {
    expect(await readOf(printsJson({ lines: [{ text: "a" }, { text: "b", confidence: 2 }] }))).toEqual({
      failure: "output",
      detail: "The confidence of line 1 is not a number from 0 to 1.",
    })
  })
})

describe("runOcrProgram tells a failed run", () => {
  test("an exit other than 0 is `exit` with the last line of standard error, whatever it printed", async () => {
    const run = await readOf(`${printsJson({ lines: [{ text: "a" }] })}\necho "model missing" >&2\nexit 4`)
    expect(run).toEqual({ failure: "exit", detail: "model missing" })
  })

  test("a run past its time is `time_limit`", async () => {
    expect(await readOf("exec sleep 30", { timeoutMs: 300 })).toEqual({ failure: "time_limit" })
  })

  test("a run that prints past the output limit is `output_limit`", async () => {
    expect(await readOf("exec yes x", { maxOutputBytes: 1000 })).toEqual({ failure: "output_limit" })
  })

  test("an abort is rethrown", async () => {
    const fake = await fakeOcr("reader", printsJson({ lines: [] }))
    const options = await optionsOf(fake.env, { signal: AbortSignal.abort() })
    expect(isAbortError(await failure(runOcrProgram(fake.path, IMAGE, options)))).toBe(true)
  })
})

describe("runOcrProgram tells a program that is not there", () => {
  test("a program that is not found is `missing`", async () => {
    const run = await runOcrProgram("/nowhere/reader", IMAGE, await optionsOf({ PATH: await tempDir() }))
    expect(run).toEqual({ missing: "The OCR program was not found; is it installed and on PATH?" })
  })

  test("a program that cannot be run is `missing`", async () => {
    const dir = await tempDir()
    const program = join(dir, "reader")
    await writeFile(program, "#!/bin/sh\n")
    await chmod(program, 0o644)
    const run = await runOcrProgram(program, IMAGE, await optionsOf({ PATH: dir }))
    expect(run).toEqual({ missing: "The OCR program could not be run: permission denied." })
  })
})
