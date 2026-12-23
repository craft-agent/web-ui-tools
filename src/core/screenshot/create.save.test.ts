import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { HOME_URL, PHONE } from "../page/check.testing"
import { FAKE_BROWSER_VERSION, pathExists } from "../page/load.testing"
import { invoke } from "../tool"
import { screenshotCreate } from "./create"
import {
  AT,
  STAMP,
  answerShots,
  answerWith,
  createArgs,
  jsonOf,
  namesIn,
  pngOf,
  restoreClock,
  screenshotSetup,
  setClock,
  shotReply,
  type ScreenshotSetup,
} from "./screenshot.testing"

beforeEach(() => setClock(AT))
afterEach(async () => {
  restoreClock()
  await removeTempDirs()
})

const DOCS_URL = `${HOME_URL}docs`
const TWO_BY_TWO = createArgs({
  pages: [
    { name: "home", url: HOME_URL },
    { name: "-docs", url: DOCS_URL },
  ],
  viewports: ["1280x800", PHONE],
})
/** The files of `TWO_BY_TWO`, in the plan's order. */
const PLAN_NAMES = [
  "home-1280x800-light.png",
  "home-375x812-touch-light.png",
  "-docs-1280x800-light.png",
  "-docs-375x812-touch-light.png",
]

const modeOf = async (path: string) => (await stat(path)).mode & 0o777

/** What a file holds and when it was last written. */
const stateOf = async (path: string) => [await readFile(path), (await stat(path)).mtimeMs]

/** Runs a call of `TWO_BY_TWO`, whose four loads all gave a file. */
async function savedTwoByTwo(setup: ScreenshotSetup) {
  await answerShots(setup, 4)
  return invoke(screenshotCreate, TWO_BY_TWO, setup.ctx)
}

describe("a call whose loads all gave a file", () => {
  test("saves one file for each load under its final name, with the bytes the driver left", async () => {
    const setup = await screenshotSetup()
    const result = await savedTwoByTwo(setup)
    const folder = join(setup.outputDir, "screenshots", STAMP)
    expect(result.folder).toBe(folder)
    expect(await namesIn(folder)).toEqual([...PLAN_NAMES, "screenshots.json"].sort())
    expect(result.files.map(({ path }) => path)).toEqual(PLAN_NAMES.map((name) => join(folder, name)))
    for (const [index, file] of result.files.entries()) {
      expect((await readFile(file.path)).equals(pngOf(`shot ${index + 1}`))).toBe(true)
    }
    expect(result.not_run).toEqual([])
    expect(result.viewports).toEqual(["1280x800", PHONE])
    expect(result.color_schemes).toEqual(["light"])
    expect(result.errors).toBeUndefined()
  })

  test("lists each file with what it shows, in the plan's order", async () => {
    const setup = await screenshotSetup()
    const result = await savedTwoByTwo(setup)
    expect(result.files.map(({ page, viewport, color_scheme }) => [page, viewport, color_scheme])).toEqual([
      ["home", "1280x800", "light"],
      ["home", PHONE, "light"],
      ["-docs", "1280x800", "light"],
      ["-docs", PHONE, "light"],
    ])
    expect(result.files[0]).toMatchObject({ width: 1280, height: 800, cut: false })
  })

  test("makes the directories mode 700, the output directory's parents too, and the files mode 600", async () => {
    const setup = await screenshotSetup()
    const parent = join(await tempDir(), "a")
    const outputDir = join(parent, "b")
    await answerShots(setup, 1)
    const result = await invoke(screenshotCreate, createArgs(), { ...setup.ctx, outputDir })
    for (const folder of [parent, outputDir, join(outputDir, "screenshots"), result.folder!]) {
      expect(await modeOf(folder)).toBe(0o700)
    }
    expect(await modeOf(result.files[0]!.path)).toBe(0o600)
    expect(await modeOf(result.manifest!)).toBe(0o600)
  })

  test("writes the manifest last, naming each file with its page, address and size", async () => {
    const setup = await screenshotSetup()
    const result = await savedTwoByTwo(setup)
    expect(result.manifest).toBe(join(result.folder!, "screenshots.json"))
    expect(await jsonOf(result.manifest!)).toEqual({
      manifest_version: 1,
      created: AT,
      browser_version: FAKE_BROWSER_VERSION,
      viewports: ["1280x800", PHONE],
      color_schemes: ["light"],
      files: result.files.map((file, index) => ({
        file: PLAN_NAMES[index],
        page: file.page,
        url: file.page === "home" ? HOME_URL : DOCS_URL,
        viewport: file.viewport,
        color_scheme: "light",
        width: 1280,
        height: 800,
        cut: false,
      })),
      not_run: [],
      redirected: [],
    })
    const manifestTime = (await stat(result.manifest!)).mtimeMs
    for (const file of result.files) expect((await stat(file.path)).mtimeMs).toBeLessThanOrEqual(manifestTime)
  })

  test("leaves no temporary name behind, and removes the scratch directory", async () => {
    const setup = await screenshotSetup()
    const result = await savedTwoByTwo(setup)
    expect((await namesIn(result.folder!)).filter((name) => name.startsWith("."))).toEqual([])
    expect(await pathExists((await setup.host.request()).scratch_dir)).toBe(false)
  })

  test("names no path of the scratch directory in the result", async () => {
    const setup = await screenshotSetup()
    const result = await savedTwoByTwo(setup)
    expect(JSON.stringify(result)).not.toContain((await setup.host.request()).scratch_dir)
  })

  test("asks the driver for one screenshot step of each load, named in the plan's order", async () => {
    const setup = await screenshotSetup()
    await savedTwoByTwo(setup)
    const { loads } = await setup.host.request()
    expect(loads.map(({ steps }) => steps)).toEqual(
      [1, 2, 3, 4].map((n) => [{ kind: "screenshot", name: `shot-${n}` }]),
    )
  })
})

describe("a load that ended at another address", () => {
  test("is saved under its page's name, and the result and the manifest list it with the address", async () => {
    const setup = await screenshotSetup()
    const url = `${HOME_URL}login`
    await setup.host.leave("shot-1.png", pngOf("one"))
    await answerWith(setup, [shotReply(1, { redirected_to: url })])
    const result = await invoke(screenshotCreate, createArgs(), setup.ctx)
    const redirected = [{ page: "home", viewport: "1280x800", color_scheme: "light" as const, url }]
    expect(result.files.map(({ path }) => path)).toEqual([join(result.folder!, "home-1280x800-light.png")])
    expect(result.redirected).toEqual(redirected)
    expect(await jsonOf(result.manifest!)).toMatchObject({ files: [{ page: "home", url: HOME_URL }], redirected })
  })
})

describe("two calls in the same second", () => {
  test("make the folders <time> and <time>-2, and the second leaves the first one's files as they were", async () => {
    const setup = await screenshotSetup()
    const first = await savedTwoByTwo(setup)
    const before = await Promise.all([...first.files.map(({ path }) => path), first.manifest!].map(stateOf))
    await answerShots(setup, 1)
    const second = await invoke(screenshotCreate, createArgs(), setup.ctx)
    expect(first.folder).toBe(join(setup.outputDir, "screenshots", STAMP))
    expect(second.folder).toBe(join(setup.outputDir, "screenshots", `${STAMP}-2`))
    expect(await namesIn(join(setup.outputDir, "screenshots"))).toEqual([STAMP, `${STAMP}-2`])
    expect(await Promise.all([...first.files.map(({ path }) => path), first.manifest!].map(stateOf))).toEqual(before)
  })
})
