import { afterEach, describe, expect, test } from "bun:test"
import { chmod, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { isAbortError } from "../../errors"
import { fakeOcr, failure, fixture, printFixture, removeTempDirs, STRAY_VARIABLE, tempDir } from "./ocr.testing"
import { parseLanguages, parseVersion, probeTesseract } from "./tesseract"

afterEach(removeTempDirs)

const LIST_LANGS = `List of available languages in "/opt/tessdata/" (3):\neng\njpn\nosd\n`

/** A fake Tesseract that answers `--version` from the fixture and `--list-langs` with three languages. */
const ANSWERS = `case "$1" in
  --version) ${printFixture("version.stdout")} ;;
  --list-langs) printf '${LIST_LANGS}' ;;
esac`

/** The context of a call whose environment is `env`, with the settings given. */
function contextOf(env: Record<string, string>, options?: Record<string, readonly string[]>) {
  return { options, runtime: { cli: "demo-cli", env } }
}

describe("parseVersion", () => {
  test("is the token after `tesseract ` on the first line of Tesseract's own output", async () => {
    expect(parseVersion(await fixture("version.stdout"))).toBe("5.5.2")
  })

  test("reads only the first line", () => {
    expect(parseVersion("leptonica 1.0\ntesseract 5.0.0\n")).toBeUndefined()
  })

  test.each(["", "tesseract", "tesseract   ", "5.5.2", "hello world"])("is undefined for %j", (text) => {
    expect(parseVersion(text)).toBeUndefined()
  })
})

describe("parseLanguages", () => {
  test("is every line after the first", () => {
    expect(parseLanguages(LIST_LANGS)).toEqual(["eng", "jpn", "osd"])
  })

  test("skips blank lines and white space, and is empty for a header alone", () => {
    expect(parseLanguages('List of available languages in "/x/" (2):\r\n eng \r\n\r\njpn\r\n')).toEqual(["eng", "jpn"])
    expect(parseLanguages("List of available languages (0):\n")).toEqual([])
    expect(parseLanguages("")).toEqual([])
  })
})

describe("probeTesseract", () => {
  test("finds `tesseract` on the PATH of the context's environment and gives its version and languages", async () => {
    const fake = await fakeOcr("tesseract", ANSWERS)
    expect(await probeTesseract(contextOf(fake.env))).toEqual({
      program: "tesseract",
      version: "5.5.2",
      languages: ["eng", "jpn", "osd"],
    })
    const calls = await fake.calls()
    expect(calls.map((call) => call.args)).toEqual([["--version"], ["--list-langs"]])
    expect(calls[0]?.env[STRAY_VARIABLE]).toBeUndefined()
  })

  test("runs the program the tesseract_path setting names, which PATH does not hold", async () => {
    const fake = await fakeOcr("tess", ANSWERS)
    const probe = await probeTesseract(contextOf({ PATH: "/usr/bin:/bin" }, { tesseract_path: [fake.path] }))
    expect(probe).toEqual({ program: fake.path, version: "5.5.2", languages: ["eng", "jpn", "osd"] })
    expect((await fake.calls()).map((call) => call.args)).toEqual([["--version"], ["--list-langs"]])
  })

  test("takes the version from standard error when that is where it was printed", async () => {
    const fake = await fakeOcr(
      "tesseract",
      ANSWERS.replace(printFixture("version.stdout"), `${printFixture("version.stdout")} >&2`),
    )
    expect(await probeTesseract(contextOf(fake.env))).toMatchObject({ version: "5.5.2" })
  })

  test("takes the languages from standard error when nothing was printed on standard output", async () => {
    const fake = await fakeOcr("tesseract", ANSWERS.replace(`printf '${LIST_LANGS}'`, `printf '${LIST_LANGS}' >&2`))
    expect(await probeTesseract(contextOf(fake.env))).toMatchObject({ languages: ["eng", "jpn", "osd"] })
  })

  test("is missing, with why, when no tesseract is on the PATH", async () => {
    const probe = await probeTesseract(contextOf({ PATH: await tempDir() }))
    expect(probe).toEqual({ missing: "Tesseract was not found; is it installed and on PATH?" })
  })

  test("is missing when the program the setting names does not exist", async () => {
    const probe = await probeTesseract(contextOf({ PATH: await tempDir() }, { tesseract_path: ["/nowhere/tesseract"] }))
    expect(probe).toEqual({ missing: "Tesseract was not found; is it installed and on PATH?" })
  })

  test("is missing when the program cannot be run", async () => {
    const dir = await tempDir()
    const program = join(dir, "tesseract")
    await writeFile(program, "#!/bin/sh\n")
    await chmod(program, 0o644)
    expect(await probeTesseract(contextOf({ PATH: dir }, { tesseract_path: [program] }))).toEqual({
      missing: "Tesseract could not be run: permission denied.",
    })
  })

  test("is missing, with its last line, when the program exits other than 0", async () => {
    const fake = await fakeOcr("tesseract", `echo "first" >&2; echo "cannot start" >&2; exit 1`)
    expect(await probeTesseract(contextOf(fake.env))).toEqual({ missing: "cannot start" })
  })

  test("is missing when the program exits other than 0 with nothing printed", async () => {
    const fake = await fakeOcr("tesseract", "exit 3")
    expect(await probeTesseract(contextOf(fake.env))).toEqual({ missing: "Tesseract exited with status 3." })
  })

  test("is missing when the program names no version", async () => {
    const fake = await fakeOcr("tesseract", "echo hello")
    expect(await probeTesseract(contextOf(fake.env))).toEqual({ missing: "Tesseract did not say its version." })
  })

  test("is missing when asking for the languages fails", async () => {
    const fake = await fakeOcr(
      "tesseract",
      `case "$1" in --version) echo "tesseract 5.5.2" ;; *) echo "no data" >&2; exit 1 ;; esac`,
    )
    expect(await probeTesseract(contextOf(fake.env))).toEqual({ missing: "no data" })
  })

  test("rethrows an abort", async () => {
    const fake = await fakeOcr("tesseract", ANSWERS)
    const error = await failure(probeTesseract({ ...contextOf(fake.env), signal: AbortSignal.abort() }))
    expect(isAbortError(error)).toBe(true)
  })

  test("refuses a context the entry point gave no runtime", async () => {
    const error = await failure(probeTesseract({}))
    expect((error as { code?: string }).code).toBe("internal_error")
  })
})
