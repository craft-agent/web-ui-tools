import { cut } from "../describe"
import { ToolError } from "../errors"
import type { ToolOptions } from "../tool"
import { MAX_VIEWPORT, MIN_VIEWPORT } from "./protocol"

/** The name of the setting that lists the viewports a page is loaded at when a call names none. */
export const VIEWPORTS_OPTION = "viewports"
/** The name of the setting that lists the color schemes a page is loaded in when a call names none. */
export const COLOR_SCHEMES_OPTION = "color_schemes"
/** How many viewports a call or the setting holds at most. */
export const MAX_VIEWPORTS = 4
/** How many color schemes a call or the setting holds at most: both. */
export const MAX_COLOR_SCHEMES = 2
/** The color schemes a page can be loaded in. */
export const COLOR_SCHEMES = ["light", "dark"] as const
/** One color scheme a page is loaded in. */
export type ColorScheme = (typeof COLOR_SCHEMES)[number]
/** The viewports when neither the call nor the setting names any: a desktop and a phone. */
export const DEFAULT_VIEWPORTS: readonly string[] = ["1440x900", "375x812-touch"]
/** The color schemes when neither the call nor the setting names any. */
export const DEFAULT_COLOR_SCHEMES: readonly ColorScheme[] = ["light"]

/** The code point budget of an entry quoted in a message, including an ellipsis when cut. */
const MAX_ENTRY_LENGTH = 80
/** A viewport's text: two sides in decimal without a leading zero, and `-touch` for a touch device. */
const VIEWPORT_TEXT = /^([1-9]\d*)x([1-9]\d*)(-touch)?$/
/** What a viewport's text may say, to write after a refusal. */
const VIEWPORT_ADVICE = `Write <width>x<height>, each side from ${MIN_VIEWPORT} to ${MAX_VIEWPORT} pixels, and add -touch for a touch device, as in 375x812-touch.`
const COLOR_SCHEME_ADVICE = "Use light, dark or both."

/** One viewport: its text, its size in pixels and whether it emulates a touch device. */
export type Viewport = {
  /** The text it was written as, which names it in findings and file names. */
  readonly label: string
  readonly width: number
  readonly height: number
  readonly touch: boolean
}

/** What differs between the two lists a call can name. */
type ListKind<T> = {
  /** The setting's name. */
  readonly option: string
  /** What one entry is, as in `is not a viewport`. */
  readonly name: string
  readonly advice: string
  readonly max: number
  readonly defaults: readonly string[]
  readonly parse: (text: string) => T | undefined
  /** What an entry is called, to tell a repeat. */
  readonly keyOf: (value: T) => string
}

/** The viewport a text writes, or `undefined` when it is none: `<width>x<height>` with `-touch` after it for a touch device. */
export function parseViewport(text: string): Viewport | undefined {
  const match = VIEWPORT_TEXT.exec(text)
  if (match === null) return undefined
  const width = Number(match[1])
  const height = Number(match[2])
  for (const side of [width, height]) {
    if (side < MIN_VIEWPORT || side > MAX_VIEWPORT) return undefined
  }
  return { label: text, width, height, touch: match[3] !== undefined }
}

function parseColorScheme(text: string): ColorScheme | undefined {
  return COLOR_SCHEMES.find((scheme) => scheme === text)
}

const VIEWPORT_KIND: ListKind<Viewport> = {
  option: VIEWPORTS_OPTION,
  name: "viewport",
  advice: VIEWPORT_ADVICE,
  max: MAX_VIEWPORTS,
  defaults: DEFAULT_VIEWPORTS,
  parse: parseViewport,
  keyOf: (viewport) => viewport.label,
}

const COLOR_SCHEME_KIND: ListKind<ColorScheme> = {
  option: COLOR_SCHEMES_OPTION,
  name: "color scheme",
  advice: COLOR_SCHEME_ADVICE,
  max: MAX_COLOR_SCHEMES,
  defaults: DEFAULT_COLOR_SCHEMES,
  parse: parseColorScheme,
  keyOf: (scheme) => scheme,
}

/** The error of a list: where it came from decides how it is worded and whether it names the setting. */
function listError(
  kind: Pick<ListKind<unknown>, "option">,
  fromSetting: boolean,
  argument: string,
  setting: string,
  extra = {},
) {
  const details = fromSetting ? { setting: kind.option, ...extra } : extra
  return new ToolError("invalid_argument", fromSetting ? setting : argument, {
    ...(Object.keys(details).length > 0 && { details }),
  })
}

/** The list of a call: the argument when given, else the setting when it is a non-empty list, else the defaults. */
function listOf<T>(kind: ListKind<T>, given: readonly string[] | undefined, options: ToolOptions | undefined): T[] {
  const value = options?.[kind.option]
  const fromSetting = given === undefined && Array.isArray(value) && value.length > 0
  const entries = given ?? (fromSetting ? (value as readonly string[]).map((entry) => entry.trim()) : kind.defaults)
  const values = entries.map((entry) => {
    const read = kind.parse(entry)
    if (read !== undefined) return read
    const shown = cut(entry, MAX_ENTRY_LENGTH)
    const rest = `is not a ${kind.name}. ${kind.advice}`
    throw listError(
      kind,
      fromSetting,
      `"${shown}" ${rest}`,
      `The ${kind.option} setting holds "${shown}", which ${rest}`,
    )
  })
  const keys = values.map(kind.keyOf)
  const repeated = keys.find((key, index) => keys.indexOf(key) !== index)
  if (repeated !== undefined) {
    const shown = cut(repeated, MAX_ENTRY_LENGTH)
    throw listError(
      kind,
      fromSetting,
      `"${shown}" is named twice; name each ${kind.name} once.`,
      `The ${kind.option} setting holds "${shown}" twice; list each once.`,
    )
  }
  if (values.length > kind.max) {
    throw listError(
      kind,
      fromSetting,
      `A call names at most ${kind.max} ${kind.name}s, not ${values.length}.`,
      `The ${kind.option} setting holds ${values.length} entries; at most ${kind.max} are allowed.`,
      { max: kind.max },
    )
  }
  return values
}

/** The viewports of a call: the argument when given, else the `viewports` setting when it is a non-empty list, else DEFAULT_VIEWPORTS; throws a ToolError `invalid_argument` for one that is wrong. */
export function viewportsOf(given: readonly string[] | undefined, options: ToolOptions | undefined): Viewport[] {
  return listOf(VIEWPORT_KIND, given, options)
}

/** The color schemes of a call: the argument when given, else the `color_schemes` setting when it is a non-empty list, else DEFAULT_COLOR_SCHEMES; throws a ToolError `invalid_argument` for one that is wrong. */
export function colorSchemesOf(given: readonly string[] | undefined, options: ToolOptions | undefined): ColorScheme[] {
  return listOf(COLOR_SCHEME_KIND, given, options)
}
