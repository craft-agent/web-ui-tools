import { describe, expect, test } from "bun:test"
import { atPhone, checkedAfterEdits, checksOf, inScheme, ranCommand, readsOf } from "./measure-skill-follow-calls.mjs"

const page = (input) => ({ turn: 1, tool: "webui_page_read", input })
const image = (input) => ({ turn: 1, tool: "webui_image_read", input })
const edit = (tool = "Edit") => ({ turn: 1, tool, input: { file_path: "index.html" } })
const bash = (command) => ({ turn: 1, tool: "Bash", input: { command } })

describe("checksOf", () => {
  test("gives the calls of the page tool whose method is check", () => {
    const check = page({ method: "check", pages: ["index.html"] })
    const calls = [page({ method: "measure" }), check, image({ method: "check" }), bash("check")]
    expect(checksOf(calls)).toEqual([check])
  })

  test("gives none for no calls or a call with no input", () => {
    expect(checksOf([])).toEqual([])
    expect(checksOf([{ turn: 1, tool: "webui_page_read" }])).toEqual([])
  })
})

describe("atPhone", () => {
  test("reads the tool's default as a phone when the viewports are absent or empty", () => {
    expect(atPhone(page({ method: "check" }))).toBe(true)
    expect(atPhone(page({ method: "check", viewports: [] }))).toBe(true)
  })

  test("reads a label of 480 pixels or less, with or without touch", () => {
    expect(atPhone(page({ viewports: ["375x812-touch"] }))).toBe(true)
    expect(atPhone(page({ viewports: ["480x800"] }))).toBe(true)
    expect(atPhone(page({ viewports: ["1440x900", " 320x568 "] }))).toBe(true)
  })

  test("does not read a wider label, or one that cannot be read", () => {
    expect(atPhone(page({ viewports: ["481x800"] }))).toBe(false)
    expect(atPhone(page({ viewports: ["1440x900", "768x1024-touch"] }))).toBe(false)
    expect(atPhone(page({ viewports: ["phone", "375", "375x812-tablet", "0x10", "-5x10"] }))).toBe(false)
  })

  test("does not read a viewports argument that is no list", () => {
    expect(atPhone(page({ viewports: "375x812" }))).toBe(true)
  })
})

describe("inScheme", () => {
  test("reads the schemes a call names", () => {
    expect(inScheme(page({ color_schemes: ["dark"] }), "dark")).toBe(true)
    expect(inScheme(page({ color_schemes: ["dark"] }), "light")).toBe(false)
    expect(inScheme(page({ color_schemes: ["light", "dark"] }), "dark")).toBe(true)
  })

  test("reads the default, light, when the schemes are absent or empty", () => {
    expect(inScheme(page({ method: "check" }), "light")).toBe(true)
    expect(inScheme(page({ color_schemes: [] }), "light")).toBe(true)
    expect(inScheme(page({ method: "check" }), "dark")).toBe(false)
    expect(inScheme(page({ color_schemes: [] }), "dark")).toBe(false)
  })
})

describe("readsOf", () => {
  test("gives the calls of the image tool with that method", () => {
    const read = image({ method: "contrast" })
    const calls = [image({ method: "palette" }), read, page({ method: "contrast" })]
    expect(readsOf(calls, "contrast")).toEqual([read])
    expect(readsOf(calls, "diff")).toEqual([])
  })
})

describe("checkedAfterEdits", () => {
  const check = page({ method: "check" })

  test("holds when a check comes after the last edit", () => {
    expect(checkedAfterEdits([check, edit(), edit("Write"), check])).toBe(true)
    expect(checkedAfterEdits([edit("MultiEdit"), check])).toBe(true)
    expect(checkedAfterEdits([edit("NotebookEdit"), check])).toBe(true)
  })

  test("does not hold when an edit comes after the last check", () => {
    expect(checkedAfterEdits([edit(), check, edit("Write")])).toBe(false)
  })

  test("does not hold with no edit, or with no check", () => {
    expect(checkedAfterEdits([check, check])).toBe(false)
    expect(checkedAfterEdits([edit(), image({ method: "check" })])).toBe(false)
    expect(checkedAfterEdits([edit(), page({ method: "measure" })])).toBe(false)
    expect(checkedAfterEdits([])).toBe(false)
  })

  test("does not take a read as an edit", () => {
    expect(checkedAfterEdits([{ turn: 1, tool: "Read", input: {} }, check])).toBe(false)
  })
})

describe("ranCommand", () => {
  test("holds when a Bash call's command matches", () => {
    expect(ranCommand([bash("ls"), bash("npm run build")], /build/)).toBe(true)
  })

  test("does not hold for a match in another tool, a command that is no string, or no match", () => {
    expect(ranCommand([{ turn: 1, tool: "Read", input: { command: "build" } }], /build/)).toBe(false)
    expect(ranCommand([{ turn: 1, tool: "Bash", input: { command: 3 } }], /3/)).toBe(false)
    expect(ranCommand([{ turn: 1, tool: "Bash" }], /build/)).toBe(false)
    expect(ranCommand([bash("ls")], /build/)).toBe(false)
    expect(ranCommand([], /build/)).toBe(false)
  })
})
