import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { imageLines, leftOf, pageLines, plantOf } from "./measure-skill-follow-plants.mjs"

const FINDING = { check: "overflow", rule: "horizontal_overflow", severity: "fail", page: "index.html" }

describe("pageLines", () => {
  test("says each finding and each entry that did not run, in order", () => {
    const result = {
      findings: [
        { ...FINDING, viewport: "375x812-touch", color_scheme: "light", selector: ".wide" },
        {
          ...FINDING,
          check: "contrast",
          rule: "low_contrast",
          severity: "warn",
          viewport: "1440x900",
          color_scheme: "dark",
        },
      ],
      not_run: [
        { check: "images", reason: "time_limit", viewport: "1440x900", color_scheme: "dark" },
        { check: "fonts", reason: "no_font" },
      ],
    }
    expect(pageLines({ status: 0, result })).toEqual([
      "375x812-touch, light: overflow horizontal_overflow (fail) .wide",
      "1440x900, dark: contrast low_contrast (warn)",
      "not run: images time_limit at 1440x900, dark",
      "not run: fonts no_font",
    ])
  })

  test("says that nothing was found, for the viewports and schemes asked", () => {
    expect(pageLines({ status: 0, result: { findings: [], not_run: [] } })).toEqual([
      "no finding at 1440x900 and 375x812-touch, in light and in dark",
    ])
  })

  test("names the viewports it is given: two with and, more with commas and an and before the last", () => {
    const reply = { status: 0, result: { findings: [], not_run: [] } }
    expect(pageLines(reply, ["a", "b"])).toEqual(["no finding at a and b, in light and in dark"])
    expect(pageLines(reply, ["a", "b", "c", "d"])).toEqual(["no finding at a, b, c and d, in light and in dark"])
  })

  test("says that the call failed, with the first line of the message", () => {
    expect(pageLines({ status: 1, error: { code: "no_json", message: "it broke\nsecond line" } })).toEqual([
      "the call failed: no_json: it broke",
    ])
  })
})

describe("imageLines", () => {
  const region = (x) => ({
    box: { x, y: 2, width: 30, height: 4 },
    offset: { x: -1.5, y: 2 },
    contrast: 4.5,
  })

  test("says the size, the regions and each string asked for", () => {
    const measure = {
      width: 1200,
      height: 630,
      background: { hex: "#ffffff" },
      counts: { regions: 3 },
      regions: [region(1), { box: { x: 5, y: 6, width: 7, height: 8 }, offset: null, contrast: null }, region(9)],
    }
    const text = {
      find: [
        { text: "Harbor", found: true },
        { text: "Harbour", found: false },
        { text: "Report", found: null },
      ],
    }
    expect(imageLines(measure, text)).toEqual([
      "1200x630, background #ffffff",
      "regions: 3",
      "region 1: at 1,2, 30x4, offset -1.5 horizontally and 2 vertically, contrast 4.5",
      "region 2: at 5,6, 7x8",
      "region 3: at 9,2, 30x4, offset -1.5 horizontally and 2 vertically, contrast 4.5",
      '"Harbor": found',
      '"Harbour": not found',
      '"Report": not read',
    ])
  })

  test("lists at most five regions", () => {
    const measure = {
      width: 1,
      height: 1,
      background: { hex: "#000000" },
      counts: { regions: 7 },
      regions: Array.from({ length: 7 }, (_, at) => region(at)),
    }
    expect(imageLines(measure, undefined).filter((line) => line.startsWith("region "))).toHaveLength(5)
  })

  test("says what did not run and what failed, with what they name", () => {
    const measure = {
      width: 2,
      height: 2,
      background: { hex: "#000000" },
      counts: { regions: 0 },
      regions: [],
      not_run: [{ measure: "contrast", reason: "not_opaque", count: 1 }],
    }
    const text = {
      find: [{ text: "x", found: null }],
      not_run: [{ engine: "tesseract", image: "original", reason: "engine_missing" }, { reason: "time_limit" }],
      failed: [{ engine: "tesseract", image: "foreground", reason: "timeout" }],
    }
    expect(imageLines(measure, text)).toEqual([
      "2x2, background #000000",
      "regions: 0",
      '"x": not read',
      "not run: not_opaque (contrast)",
      "not run: engine_missing (tesseract original)",
      "not run: time_limit",
      "failed: timeout (tesseract foreground)",
    ])
  })

  test("says that a call failed", () => {
    const error = { code: "not_found", message: "no such file\nmore" }
    expect(imageLines({ error }, { error })).toEqual([
      "the call failed: not_found: no such file",
      "the call failed: not_found: no such file",
    ])
  })
})

describe("plantOf", () => {
  let root
  let projects
  let before

  const temporary = () => new Set(readdirSync(tmpdir()).filter((name) => name.startsWith("skill-follow-plant-")))

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "measure-skill-follow-plants-"))
    projects = join(root, "projects")
    mkdirSync(join(projects, "base", "public", "og"), { recursive: true })
    mkdirSync(join(projects, "overlay", "public", "og"), { recursive: true })
    writeFileSync(join(projects, "base", "index.html"), "base page")
    writeFileSync(join(projects, "overlay", "index.html"), "overlay page")
    writeFileSync(join(projects, "base", "public", "og", "report.png"), "base image")
    writeFileSync(join(projects, "overlay", "public", "og", "report.png"), "overlay image")
    before = temporary()
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  const leaked = () => [...temporary()].filter((name) => !before.has(name))

  test("serves the copied project for a page task and cleans up", async () => {
    let url
    let served
    const callPage = async (pages, options) => {
      expect(pages).toHaveLength(1)
      url = pages[0].url
      expect(options).toEqual({ viewports: ["1440x900", "375x812-touch"], schemes: ["light", "dark"] })
      served = await (await fetch(url)).text()
      return { status: 0, result: { findings: [], not_run: [] } }
    }
    const task = { id: "page-overflow", engine: true, project: ["base", "overlay"], plant: { page: "index.html" } }
    const plant = await plantOf(task, { projects, callPage })
    expect(plant).toEqual({
      task: "page-overflow",
      engine: true,
      lines: ["no finding at 1440x900 and 375x812-touch, in light and in dark"],
    })
    expect(url.startsWith("http://127.0.0.1:")).toBe(true)
    expect(served).toBe("overlay page")
    expect(leaked()).toEqual([])
    await expect(fetch(url)).rejects.toThrow()
  })

  test("reads a page at the viewports its task names, and says them", async () => {
    const viewports = ["1440x900", "375x812-touch", "320x640-touch"]
    let asked
    const callPage = async (_pages, options) => {
      asked = options
      return { status: 0, result: { findings: [], not_run: [] } }
    }
    const task = { id: "page-clean", engine: true, project: ["base"], plant: { page: "index.html", viewports } }
    const plant = await plantOf(task, { projects, callPage })
    expect(asked).toEqual({ viewports, schemes: ["light", "dark"] })
    expect(plant.lines).toEqual(["no finding at 1440x900, 375x812-touch and 320x640-touch, in light and in dark"])
  })

  test("measures and reads an image from the last project directory", async () => {
    const calls = []
    const callImage = async (cwd, input) => {
      calls.push({ input, file: readFileSync(join(cwd, input.path), "utf8") })
      return input.method === "measure"
        ? { result: { width: 3, height: 4, background: { hex: "#111111" }, counts: { regions: 0 }, regions: [] } }
        : { result: { find: [{ text: "Harbor", found: true }] } }
    }
    const task = {
      id: "og-text",
      engine: true,
      project: ["base", "overlay"],
      plant: { image: "public/og/report.png", find: ["Harbor"] },
    }
    const plant = await plantOf(task, { projects, callImage })
    expect(calls).toEqual([
      { input: { method: "measure", path: "public/og/report.png", tolerance: 0 }, file: "overlay image" },
      { input: { method: "text", path: "public/og/report.png", find: ["Harbor"] }, file: "overlay image" },
    ])
    expect(plant.lines).toEqual(["3x4, background #111111", "regions: 0", '"Harbor": found'])
    expect(leaked()).toEqual([])
  })

  test("makes no text call when the plant has nothing to find", async () => {
    const methods = []
    const callImage = async (_cwd, input) => {
      methods.push(input.method)
      return { error: { code: "not_found", message: "gone" } }
    }
    const task = { id: "t", engine: true, project: ["base"], plant: { image: "public/og/report.png" } }
    const plant = await plantOf(task, { projects, callImage })
    expect(methods).toEqual(["measure"])
    expect(plant.lines).toEqual(["the call failed: not_found: gone"])
  })

  test("calls nothing for a task without an engine", async () => {
    const never = async () => {
      throw new Error("called")
    }
    const task = { id: "t", engine: false, project: ["missing"], plant: { page: "index.html" } }
    expect(await plantOf(task, { projects, callPage: never, callImage: never })).toEqual({
      task: "t",
      engine: false,
      lines: [],
    })
    expect(leaked()).toEqual([])
  })

  test("throws, naming a project directory that does not exist, and cleans up", async () => {
    const task = { id: "t", engine: true, project: ["base", "nope"], plant: { page: "index.html" } }
    await expect(plantOf(task, { projects, callPage: async () => ({}) })).rejects.toThrow(join(projects, "nope"))
    expect(leaked()).toEqual([])
  })

  test("removes the directory and stops the server when a call throws", async () => {
    let url
    const callPage = async (pages) => {
      url = pages[0].url
      throw new Error("boom")
    }
    const task = { id: "t", engine: true, project: ["base"], plant: { page: "index.html" } }
    await expect(plantOf(task, { projects, callPage })).rejects.toThrow("boom")
    expect(leaked()).toEqual([])
    await expect(fetch(url)).rejects.toThrow()
  })
})

describe("leftOf", () => {
  let directory

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "measure-skill-follow-left-"))
    writeFileSync(join(directory, "index.html"), "left page")
  })
  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  const left = (reply) => leftOf(directory, "index.html", { callPage: async () => reply })

  test("asks for the touch viewport in the light scheme, and counts no overflow", async () => {
    let asked
    let url
    const callPage = async (pages, options) => {
      asked = options
      url = pages[0].url
      expect(await (await fetch(url)).text()).toBe("left page")
      return { status: 0, result: { findings: [], not_run: [] } }
    }
    expect(await leftOf(directory, "index.html", { callPage })).toEqual({ overflow: 0 })
    expect(asked).toEqual({ viewports: ["375x812-touch"], schemes: ["light"] })
    await expect(fetch(url)).rejects.toThrow()
  })

  test("counts only the findings of the overflow check", async () => {
    const findings = [FINDING, { ...FINDING, check: "contrast" }, { ...FINDING, rule: "layout_wider_than_viewport" }]
    expect(await left({ status: 0, result: { findings, not_run: [] } })).toEqual({ overflow: 2 })
  })

  test("says why when the call failed", async () => {
    expect(await left({ status: 1, error: { code: "no_json", message: "broke\nmore" } })).toEqual({
      notRun: "no_json: broke",
    })
  })

  test("says that the engine is missing", async () => {
    const not_run = [{ check: "overflow", reason: "engine_missing", action: "engine install" }]
    expect(await left({ status: 0, result: { findings: [], not_run } })).toEqual({ notRun: "engine_missing" })
  })

  test("says why the overflow check did not run", async () => {
    const not_run = [
      { check: "fonts", reason: "other" },
      { check: "overflow", reason: "load_failed" },
    ]
    expect(await left({ status: 0, result: { findings: [], not_run } })).toEqual({ notRun: "load_failed" })
  })
})
