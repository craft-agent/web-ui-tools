import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { toolError } from "../page/load.testing"
import { acceptanceImage } from "./measure.testing"
import { callImage, IMAGE_NAME, readImage, readSetup, writePng } from "./read.testing"
import { callText, contextOf, fakeTesseract, textSetup } from "./read.text.testing"

afterEach(removeTempDirs)

/** An argument of the other method, given with `method`, and the argument's name and the method it belongs to. */
const FOREIGN: [method: "text" | "measure", patch: Record<string, unknown>, argument: string, owner: string][] = [
  ["text", { gap: 8 }, "gap", "measure"],
  ["text", { min_contrast: 3 }, "min_contrast", "measure"],
  ["text", { center_tolerance: 5 }, "center_tolerance", "measure"],
  ["measure", { find: ["a"] }, "find", "text"],
  ["measure", { languages: ["eng"] }, "languages", "text"],
]

/** What the arguments `find` and `languages` may not be. */
const REFUSED: [string, Record<string, unknown>][] = [
  ["21 strings to find", { find: Array.from({ length: 21 }, (_, index) => `s${index}`) }],
  ["an empty string to find", { find: [""] }],
  ["a string of only spaces to find", { find: [" \t\n "] }],
  ["a string of 201 characters to find", { find: ["a".repeat(201)] }],
  ["a find that is no list", { find: "text" }],
  ["a language with a +", { languages: ["eng+jpn"] }],
  ["a language with a /", { languages: ["../eng"] }],
  ["a language that is empty", { languages: [""] }],
  ["a language of 33 characters", { languages: ["a".repeat(33)] }],
  ["9 languages", { languages: Array.from({ length: 9 }, (_, index) => `l${index}`) }],
  ["no language", { languages: [] }],
  ["a language of non-ASCII letters", { languages: ["日本語"] }],
]

describe("the arguments of a text call", () => {
  test.each(FOREIGN)(
    "%s refuses %j as invalid_argument, naming the argument and the method it belongs to",
    async (method, patch, argument, owner) => {
      const { ctx } = await readSetup()
      await writePng(ctx.cwd, IMAGE_NAME, acceptanceImage())
      const error = await toolError(callImage(ctx, { method, path: IMAGE_NAME, ...patch }))
      expect(error.code).toBe("invalid_argument")
      expect(error.message).toContain(argument)
      expect(error.message).toContain(owner)
    },
  )

  test.each(REFUSED)("%s is refused as invalid_argument", async (_name, patch) => {
    const fake = await fakeTesseract()
    const error = await toolError(callText(contextOf(await textSetup(fake.env)), patch))
    expect(error.code).toBe("invalid_argument")
    expect((await fake.calls()).length).toBe(0)
  })

  test("the bounds themselves are accepted", async () => {
    const fake = await fakeTesseract()
    const ctx = contextOf(await textSetup(fake.env))
    const find = Array.from({ length: 20 }, (_, index) => `${index}${"a".repeat(index === 0 ? 199 : 0)}`)
    const languages = Array.from({ length: 8 }, (_, index) => (index === 0 ? "a".repeat(32) : `l_${index}`))
    expect((await callText(ctx, { find, languages })).find).toHaveLength(20)
  })

  test("tolerance belongs to both methods", async () => {
    const fake = await fakeTesseract()
    const ctx = contextOf(await textSetup(fake.env))
    expect((await callText(ctx, { tolerance: 3 })).readings).toHaveLength(4)
    expect((await readImage(ctx, { tolerance: 3 })).sampling?.tolerance).toBe(3)
  })
})

describe("the result of measure", () => {
  test("has no languages, readings, failed or find", async () => {
    const { ctx } = await readSetup()
    await writePng(ctx.cwd, IMAGE_NAME, acceptanceImage())
    const result = await readImage(ctx)
    for (const key of ["languages", "readings", "failed", "find"]) expect(key in result).toBe(false)
    expect(result.counts).toBeDefined()
  })
})
