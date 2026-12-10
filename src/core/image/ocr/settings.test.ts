import { describe, expect, test } from "bun:test"
import { ToolError } from "../../errors"
import {
  DEFAULT_OCR_LANGUAGES,
  MAX_OCR_LANGUAGES,
  OCR_LANGUAGES_OPTION,
  OCR_PROGRAM_OPTION,
  TESSERACT_PATH_OPTION,
  ocrLanguagesOf,
  ocrProgramOf,
  tesseractPathOf,
} from "./settings"

/** The refusal `work` throws, or undefined when it does not. */
function refusal(work: () => unknown): ToolError | undefined {
  try {
    work()
  } catch (error) {
    if (error instanceof ToolError) return error
    throw error
  }
  return undefined
}

describe("the names", () => {
  test("are the settings' own", () => {
    expect([TESSERACT_PATH_OPTION, OCR_PROGRAM_OPTION, OCR_LANGUAGES_OPTION]).toEqual([
      "tesseract_path",
      "ocr_program",
      "ocr_languages",
    ])
    expect(MAX_OCR_LANGUAGES).toBe(8)
    expect(DEFAULT_OCR_LANGUAGES).toEqual(["eng"])
  })
})

describe.each([
  ["tesseractPathOf", tesseractPathOf, "tesseract_path"],
  ["ocrProgramOf", ocrProgramOf, "ocr_program"],
] as const)("%s", (_name, read, setting) => {
  test("is undefined when the setting is not set or holds no path", () => {
    expect(read(undefined)).toBeUndefined()
    expect(read({})).toBeUndefined()
    expect(read({ [setting]: [] })).toBeUndefined()
  })

  test("is the one absolute path of the setting", () => {
    expect(read({ [setting]: ["/opt/bin/program"] })).toBe("/opt/bin/program")
  })

  test.each([
    ["a text", "/opt/bin/program"],
    ["a number", 3],
    ["two paths", ["/a", "/b"]],
    ["a relative path", ["bin/program"]],
    ["an empty text", [""]],
    ["a value that is no text", [3]],
  ])("refuses %s as invalid_argument naming the setting", (_case, value) => {
    const error = refusal(() => read({ [setting]: value as string }))
    expect(error?.code).toBe("invalid_argument")
    expect(error?.details).toEqual({ setting })
    expect(error?.message).toContain(setting)
  })
})

describe("ocrLanguagesOf", () => {
  test("is the argument when given", () => {
    expect(ocrLanguagesOf(["deu", "fra"], { ocr_languages: ["jpn"] })).toEqual(["deu", "fra"])
  })

  test("is the setting when the argument is not given", () => {
    expect(ocrLanguagesOf(undefined, { ocr_languages: ["jpn", "eng"] })).toEqual(["jpn", "eng"])
  })

  test("is the default when neither is given, and the setting is empty or absent", () => {
    expect(ocrLanguagesOf(undefined, undefined)).toEqual(["eng"])
    expect(ocrLanguagesOf(undefined, { ocr_languages: [] })).toEqual(["eng"])
    expect(ocrLanguagesOf([], {})).toEqual(["eng"])
  })

  test("names each language once, in order", () => {
    expect(ocrLanguagesOf(["eng", "jpn", "eng"], undefined)).toEqual(["eng", "jpn"])
  })

  test.each(["eng", "chi_sim", "Latin", "a".repeat(32), "script_Hans_vert2"])("takes %s", (language) => {
    expect(ocrLanguagesOf([language], undefined)).toEqual([language])
  })

  test.each(["", "a".repeat(33), "eng+jpn", "../eng", "en g", "日本語", "eng-us", "eng\n"])(
    "refuses the language %j of an argument as invalid_argument",
    (language) => {
      const error = refusal(() => ocrLanguagesOf([language], undefined))
      expect(error?.code).toBe("invalid_argument")
      expect(error?.details).toBeUndefined()
    },
  )

  test("refuses more than the most languages, in the argument", () => {
    const many = Array.from({ length: MAX_OCR_LANGUAGES + 1 }, (_, index) => `l${index}`)
    expect(refusal(() => ocrLanguagesOf(many, undefined))?.code).toBe("invalid_argument")
    expect(ocrLanguagesOf(many.slice(1), undefined)).toHaveLength(MAX_OCR_LANGUAGES)
  })

  test.each([
    ["a text", "eng"],
    ["a number", 3],
    ["a language with a bad character", ["eng", "j p"]],
    ["a language that is no text", [3]],
    ["too many languages", Array.from({ length: MAX_OCR_LANGUAGES + 1 }, (_, index) => `l${index}`)],
  ])("refuses a setting that is %s naming the setting, even when the argument is given", (_case, value) => {
    const error = refusal(() => ocrLanguagesOf(["eng"], { ocr_languages: value as string }))
    expect(error?.code).toBe("invalid_argument")
    expect(error?.details).toEqual({ setting: "ocr_languages" })
    expect(refusal(() => ocrLanguagesOf(undefined, { ocr_languages: value as string }))?.details).toEqual({
      setting: "ocr_languages",
    })
  })
})
