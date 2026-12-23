import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test"
import * as fs from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../engine/engine.testing"
import { HOME_URL } from "../page/check.testing"
import { pathExists } from "../page/load.testing"
import { invoke } from "../tool"
import { screenshotCreate } from "./create"
import {
  AT,
  STAMP,
  answerShots,
  answerWith,
  createArgs,
  namesIn,
  pngOf,
  restoreClock,
  screenshotSetup,
  setClock,
  shotReply,
} from "./screenshot.testing"

beforeEach(() => setClock(AT))
afterEach(async () => {
  mock.restore()
  restoreClock()
  await removeTempDirs()
})

const SAVE_FAILED = "The screenshot could not be saved to the output directory."
const TWO_PAGES = createArgs({
  pages: [
    { name: "one", url: HOME_URL },
    { name: "two", url: HOME_URL },
  ],
})

describe("a manifest that cannot be written", () => {
  test("is recorded under errors.manifest, the result has no manifest, and the files stay", async () => {
    const setup = await screenshotSetup()
    const link = fs.link
    spyOn(fs, "link").mockImplementation(async (existing, target) => {
      if (String(target).endsWith("screenshots.json")) await fs.mkdir(target)
      return link(existing, target)
    })
    await answerShots(setup, 2)
    const result = await invoke(screenshotCreate, TWO_PAGES, setup.ctx)
    const folder = join(setup.outputDir, "screenshots", STAMP)
    expect(result.folder).toBe(folder)
    expect(result.manifest).toBeNull()
    expect(result.errors?.manifest).toStartWith("internal_error: ")
    expect(result.errors?.manifest).not.toContain(setup.outputDir)
    expect(result.files.map(({ path }) => path)).toEqual([
      join(folder, "one-1280x800-light.png"),
      join(folder, "two-1280x800-light.png"),
    ])
    expect(await namesIn(folder)).toEqual(["one-1280x800-light.png", "screenshots.json", "two-1280x800-light.png"])
  })
})

describe("a file that cannot be saved", () => {
  test("is screenshot_failed with a fixed sentence, and the others go on", async () => {
    const setup = await screenshotSetup()
    spyOn(fs, "copyFile").mockRejectedValueOnce(new Error(`no room at ${setup.outputDir}`))
    await answerShots(setup, 2)
    const result = await invoke(screenshotCreate, TWO_PAGES, setup.ctx)
    expect(result.files.map(({ page }) => page)).toEqual(["two"])
    expect(result.not_run).toEqual([
      { reason: "screenshot_failed", page: "one", viewport: "1280x800", color_scheme: "light", detail: SAVE_FAILED },
    ])
    expect(await namesIn(result.folder!)).toEqual(["screenshots.json", "two-1280x800-light.png"])
  })

  test("when none can be saved, the folder this call made is removed and the result has none", async () => {
    const setup = await screenshotSetup()
    spyOn(fs, "copyFile").mockRejectedValue(new Error("no room"))
    await answerShots(setup, 2)
    const result = await invoke(screenshotCreate, TWO_PAGES, setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, files: [] })
    expect(result.not_run.map(({ reason, detail }) => [reason, detail])).toEqual([
      ["screenshot_failed", SAVE_FAILED],
      ["screenshot_failed", SAVE_FAILED],
    ])
    expect(await pathExists(join(setup.outputDir, "screenshots", STAMP))).toBe(false)
    expect(await namesIn(join(setup.outputDir, "screenshots"))).toEqual([])
  })

  test("when none can be saved, the result still lists the load that ended at another address", async () => {
    const setup = await screenshotSetup()
    const url = `${HOME_URL}login`
    spyOn(fs, "copyFile").mockRejectedValue(new Error("no room"))
    await setup.host.leave("shot-1.png", pngOf("one"))
    await answerWith(setup, [shotReply(1, { redirected_to: url })])
    const result = await invoke(screenshotCreate, createArgs(), setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, files: [] })
    expect(result.redirected).toEqual([{ page: "home", viewport: "1280x800", color_scheme: "light", url }])
  })
})
