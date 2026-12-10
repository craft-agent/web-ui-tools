import { isAbsolute } from "node:path"
import { ToolError } from "../../errors"
import type { ToolOptions } from "../../tool"

/** The name of the setting that gives the path of Tesseract, for a harness whose `PATH` lacks it. */
export const TESSERACT_PATH_OPTION = "tesseract_path"
/** The name of the setting that gives the path of the OCR program a person built. */
export const OCR_PROGRAM_OPTION = "ocr_program"
/** The name of the setting that gives the languages of a call that names none. */
export const OCR_LANGUAGES_OPTION = "ocr_languages"

/** The languages when neither a call nor the setting names any: the one every package of Tesseract installs. */
export const DEFAULT_OCR_LANGUAGES: readonly string[] = ["eng"]
/** The most languages a call or the setting names. */
export const MAX_OCR_LANGUAGES = 8
/** The most characters of a language's name. */
export const MAX_LANGUAGE_LENGTH = 32
/** What a language's name is made of: letters, digits and `_`, so it can neither name a path nor join a list. */
export const LANGUAGE_NAME = /^[A-Za-z0-9_]+$/

/** The refusal of a setting that is no usable value, which names the setting. */
function badSetting(option: string, rule: string): ToolError {
  return new ToolError("invalid_argument", `The ${option} setting must be ${rule}.`, { details: { setting: option } })
}

/** Whether a value is an absolute path. */
function isAbsolutePath(value: unknown): value is string {
  return typeof value === "string" && isAbsolute(value)
}

/** The one absolute path of a program's setting, or undefined when it is not set; any other value refuses the call. */
function programPathOf(option: string, options: ToolOptions | undefined): string | undefined {
  const value = options?.[option]
  if (value === undefined) return undefined
  const paths: readonly unknown[] = Array.isArray(value) ? value : []
  if (!Array.isArray(value) || paths.length > 1 || !paths.every(isAbsolutePath)) {
    throw badSetting(option, "one absolute path")
  }
  return paths[0] as string | undefined
}

/** The path of Tesseract the `tesseract_path` setting gives, or undefined when it is not set. */
export function tesseractPathOf(options: ToolOptions | undefined): string | undefined {
  return programPathOf(TESSERACT_PATH_OPTION, options)
}

/** The path of the OCR program the `ocr_program` setting gives, or undefined when it is not set. */
export function ocrProgramOf(options: ToolOptions | undefined): string | undefined {
  return programPathOf(OCR_PROGRAM_OPTION, options)
}

/** Whether a value is the name of a language: 1 to 32 characters of ASCII letters, digits and `_`. */
function isLanguageName(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_LANGUAGE_LENGTH && LANGUAGE_NAME.test(value)
}

/** Whether a value is a list of 1 to `MAX_OCR_LANGUAGES` language names. */
function isLanguageList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_OCR_LANGUAGES && value.every(isLanguageName)
}

/** The `ocr_languages` setting's languages, or undefined when it is not set or empty; any other value refuses the call. */
function settingLanguagesOf(options: ToolOptions | undefined): readonly string[] | undefined {
  const value = options?.[OCR_LANGUAGES_OPTION]
  if (value === undefined || (Array.isArray(value) && value.length === 0)) return undefined
  if (!isLanguageList(value)) {
    throw badSetting(
      OCR_LANGUAGES_OPTION,
      `at most ${MAX_OCR_LANGUAGES} languages, each 1 to ${MAX_LANGUAGE_LENGTH} letters, digits or underscores`,
    )
  }
  return value
}

/**
 * The languages of a call: the argument when given and not empty, else the `ocr_languages` setting, else
 * `DEFAULT_OCR_LANGUAGES`; each name once, in order. A setting that is no list of languages is `invalid_argument`
 * whether or not the argument overrides it.
 */
export function ocrLanguagesOf(given: readonly string[] | undefined, options: ToolOptions | undefined): string[] {
  const setting = settingLanguagesOf(options)
  const languages = given !== undefined && given.length > 0 ? given : (setting ?? DEFAULT_OCR_LANGUAGES)
  if (!isLanguageList(languages)) {
    throw new ToolError(
      "invalid_argument",
      `The languages must be at most ${MAX_OCR_LANGUAGES} names, each 1 to ${MAX_LANGUAGE_LENGTH} letters, digits or underscores.`,
    )
  }
  return [...new Set(languages)]
}
