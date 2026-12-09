import { describe, expect, test } from "bun:test"
import { isToolError, type ToolError } from "../errors"
import {
  DEFAULT_COLOR_SCHEMES,
  DEFAULT_VIEWPORTS,
  MAX_COLOR_SCHEMES,
  MAX_VIEWPORTS,
  colorSchemesOf,
  parseViewport,
  viewportsOf,
} from "./viewport"

function refusal(read: () => unknown): ToolError {
  try {
    read()
  } catch (error) {
    if (isToolError(error)) return error
    throw error
  }
  throw new Error("it was read")
}

describe("parseViewport", () => {
  test.each([
    ["1440x900", { label: "1440x900", width: 1440, height: 900, touch: false }],
    ["375x812-touch", { label: "375x812-touch", width: 375, height: 812, touch: true }],
    ["240x240", { label: "240x240", width: 240, height: 240, touch: false }],
    ["2560x2560", { label: "2560x2560", width: 2560, height: 2560, touch: false }],
  ])("reads %s", (text, viewport) => {
    expect(parseViewport(text)).toEqual(viewport)
  })

  test.each([
    "239x900",
    "2561x900",
    "1440X900",
    " 1440x900",
    "1440x900-Touch",
    "1440x900-touch-touch",
    "01440x900",
    "1440",
    "x",
    "",
  ])("refuses %p", (text) => {
    expect(parseViewport(text)).toBeUndefined()
  })
})

describe("viewportsOf", () => {
  test("the argument beats the setting, which beats the default", () => {
    const options = { viewports: ["800x600"] }
    expect(viewportsOf(["1024x768"], options).map((v) => v.label)).toEqual(["1024x768"])
    expect(viewportsOf(undefined, options).map((v) => v.label)).toEqual(["800x600"])
    expect(viewportsOf(undefined, undefined).map((v) => v.label)).toEqual([...DEFAULT_VIEWPORTS])
  })

  test("an empty setting falls back to the default", () => {
    expect(viewportsOf(undefined, { viewports: [] }).map((v) => v.label)).toEqual([...DEFAULT_VIEWPORTS])
  })

  test("a setting's entries are trimmed", () => {
    expect(viewportsOf(undefined, { viewports: [" 800x600 "] })[0]?.label).toBe("800x600")
  })

  test("an argument that is no viewport is refused", () => {
    const error = refusal(() => viewportsOf(["wide"], undefined))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toStartWith('"wide" is not a viewport. Write <width>x<height>, each side from 240 to 2560')
    expect(error.details).toBeUndefined()
  })

  test("a setting that is no viewport is refused, naming the setting", () => {
    const error = refusal(() => viewportsOf(undefined, { viewports: ["wide"] }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toStartWith('The viewports setting holds "wide", which is not a viewport.')
    expect(error.details).toEqual({ setting: "viewports" })
  })

  test("a quoted entry is cut", () => {
    const error = refusal(() => viewportsOf(["x".repeat(200)], undefined))
    expect(Array.from(error.message.split('"')[1]!)).toHaveLength(80)
  })

  test("a repeat is refused in both forms", () => {
    const argument = refusal(() => viewportsOf(["800x600", "800x600"], undefined))
    expect(argument.message).toStartWith('"800x600" is named twice')
    const setting = refusal(() => viewportsOf(undefined, { viewports: ["800x600", "800x600"] }))
    expect(setting.message).toStartWith('The viewports setting holds "800x600" twice')
    expect(setting.details).toEqual({ setting: "viewports" })
  })

  test("more than the most are refused in both forms", () => {
    const many = Array.from({ length: MAX_VIEWPORTS + 1 }, (_, index) => `${300 + index}x600`)
    const argument = refusal(() => viewportsOf(many, undefined))
    expect(argument.message).toStartWith(`A call names at most ${MAX_VIEWPORTS} viewports`)
    expect(argument.details).toEqual({ max: MAX_VIEWPORTS })
    const setting = refusal(() => viewportsOf(undefined, { viewports: many }))
    expect(setting.message).toStartWith("The viewports setting holds 5 entries")
    expect(setting.details).toEqual({ setting: "viewports", max: MAX_VIEWPORTS })
  })
})

describe("colorSchemesOf", () => {
  test("the argument beats the setting, which beats the default", () => {
    expect(colorSchemesOf(["dark"], { color_schemes: ["light"] })).toEqual(["dark"])
    expect(colorSchemesOf(undefined, { color_schemes: ["light", "dark"] })).toEqual(["light", "dark"])
    expect(colorSchemesOf(undefined, undefined)).toEqual([...DEFAULT_COLOR_SCHEMES])
    expect(colorSchemesOf(undefined, { color_schemes: [] })).toEqual([...DEFAULT_COLOR_SCHEMES])
  })

  test("an argument that is no color scheme is refused", () => {
    const error = refusal(() => colorSchemesOf(["sepia"], undefined))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe('"sepia" is not a color scheme. Use light, dark or both.')
    expect(error.details).toBeUndefined()
  })

  test("a setting that is no color scheme is refused, naming the setting", () => {
    const error = refusal(() => colorSchemesOf(undefined, { color_schemes: ["Dark"] }))
    expect(error.message).toStartWith('The color_schemes setting holds "Dark", which is not a color scheme.')
    expect(error.details).toEqual({ setting: "color_schemes" })
  })

  test("a repeat and too many are refused", () => {
    expect(refusal(() => colorSchemesOf(["dark", "dark"], undefined)).message).toStartWith('"dark" is named twice')
    const many = ["light", "dark", "light"]
    const error = refusal(() => colorSchemesOf(undefined, { color_schemes: many }))
    expect(error.code).toBe("invalid_argument")
    expect(MAX_COLOR_SCHEMES).toBe(2)
  })
})
