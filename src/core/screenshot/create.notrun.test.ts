import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { HOME_URL, loadReply, pointsOf } from "../page/check.testing"
import { MAX_EXCERPT } from "../page/limits"
import { SCRATCH, pathExists } from "../page/load.testing"
import type { DriverStepResult } from "../page/protocol"
import { invoke } from "../tool"
import { screenshotCreate } from "./create"
import {
  AT,
  STAMP,
  answerWith,
  createArgs,
  jsonOf,
  namesIn,
  pngOf,
  restoreClock,
  screenshotSetup,
  setClock,
  shotReply,
  shotStep,
  type ScreenshotSetup,
} from "./screenshot.testing"
import { FILE_REFUSED, STEP_FAILED } from "./take"

beforeEach(() => setClock(AT))
afterEach(async () => {
  restoreClock()
  await removeTempDirs()
})

const pagesNamed = (...names: string[]) => createArgs({ pages: names.map((name) => ({ name, url: HOME_URL })) })

describe("loads that gave no file", () => {
  test("one that failed, one redirected outside the rule, one that went on and one not reached are not_run; the others are saved", async () => {
    const setup = await screenshotSetup()
    await setup.host.leave("shot-1.png", pngOf("one"))
    await answerWith(setup, [
      shotReply(1),
      loadReply(2, { outcome: "load_failed", detail: "x".repeat(MAX_EXCERPT * 2) }),
      loadReply(3, { outcome: "redirect_blocked", detail: "went to another host" }),
      loadReply(4, { outcome: "time_limit", detail: "took too long" }),
      loadReply(5, { outcome: "navigated", detail: "went on to another address" }),
    ])
    const result = await invoke(screenshotCreate, pagesNamed("one", "two", "three", "four", "five"), setup.ctx)
    expect(result.files.map(({ page }) => page)).toEqual(["one"])
    expect(result.not_run.map(({ reason, page }) => [reason, page])).toEqual([
      ["load_failed", "two"],
      ["redirect_blocked", "three"],
      ["time_limit", "four"],
      ["navigated", "five"],
    ])
    expect(result.not_run[3]!.detail).toBe("went on to another address")
    expect(result.not_run[0]).toMatchObject({ viewport: "1280x800", color_scheme: "light" })
    expect(pointsOf(result.not_run[0]!.detail!)).toBe(MAX_EXCERPT)
    expect(result.not_run[1]!.detail).toBe("went to another host")
    expect(result.not_run[2]).not.toHaveProperty("detail")
    expect(await jsonOf(result.manifest!)).toMatchObject({ not_run: result.not_run })
  })

  test("one that failed after it was redirected has no file and is in not_run and redirected", async () => {
    const setup = await screenshotSetup()
    const url = `${HOME_URL}login`
    await setup.host.leave("shot-1.png", pngOf("one"))
    await answerWith(setup, [shotReply(1), loadReply(2, { outcome: "load_failed", redirected_to: url })])
    const result = await invoke(screenshotCreate, pagesNamed("one", "two"), setup.ctx)
    const redirected = [{ page: "two", viewport: "1280x800", color_scheme: "light" as const, url }]
    expect(result.files.map(({ page }) => page)).toEqual(["one"])
    expect(result.not_run.map(({ reason, page }) => [reason, page])).toEqual([["load_failed", "two"]])
    expect(result.redirected).toEqual(redirected)
    expect(await jsonOf(result.manifest!)).toMatchObject({ redirected })
  })

  test("a call whose loads all failed saves nothing, makes no folder and still lists where they ended", async () => {
    const setup = await screenshotSetup()
    const url = `${HOME_URL}login`
    await answerWith(setup, [loadReply(1, { outcome: "load_failed", redirected_to: url })])
    const result = await invoke(screenshotCreate, createArgs(), setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, files: [] })
    expect(result.redirected).toEqual([{ page: "home", viewport: "1280x800", color_scheme: "light", url }])
    expect(await pathExists(setup.outputDir)).toBe(false)
  })

  test("a call whose loads all failed saves nothing and makes no folder", async () => {
    const setup = await screenshotSetup()
    await answerWith(setup, [
      loadReply(1, { outcome: "load_failed", detail: "refused" }),
      loadReply(2, { outcome: "time_limit" }),
    ])
    const result = await invoke(screenshotCreate, pagesNamed("one", "two"), setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, files: [] })
    expect(result.not_run.map(({ reason }) => reason)).toEqual(["load_failed", "time_limit"])
    expect(result.errors).toBeUndefined()
    expect(await pathExists(setup.outputDir)).toBe(false)
  })
})

describe("what the driver is not trusted with", () => {
  type Step = DriverStepResult | undefined
  type Case = [name: string, prepare: (setup: ScreenshotSetup) => Promise<Step>, detail: string]

  /** A file elsewhere that starts as a PNG does. */
  async function outsideFile(): Promise<string> {
    const path = join(await tempDir(), "elsewhere.png")
    await writeFile(path, pngOf("outside"))
    return path
  }

  const CASES: Case[] = [
    ["a path outside the scratch directory", async () => shotStep(1, { path: await outsideFile() }), FILE_REFUSED],
    [
      "a relative path",
      async (setup) => {
        await setup.host.leave("shot-1.png", pngOf("relative"))
        return shotStep(1, { path: "shot-1.png" })
      },
      FILE_REFUSED,
    ],
    [
      "a link in the scratch directory to a file elsewhere",
      async (setup) => {
        await setup.host.leaveLink("shot-1.png", await outsideFile())
        return shotStep(1)
      },
      FILE_REFUSED,
    ],
    [
      "a file that is no PNG",
      async (setup) => {
        await setup.host.leave("shot-1.png", "<html>not an image</html>")
        return shotStep(1)
      },
      FILE_REFUSED,
    ],
    ["a file that is not there", async () => shotStep(1, { path: `${SCRATCH}/missing.png` }), FILE_REFUSED],
    [
      "a step that failed",
      async () => ({ ok: false, kind: "screenshot", error: "boom at /private/place?token=secret" }),
      STEP_FAILED,
    ],
    ["a step that gave no result", async () => undefined, STEP_FAILED],
  ]

  test("a call whose only screenshot was refused makes no folder", async () => {
    const setup = await screenshotSetup()
    await setup.host.leave("shot-1.png", "not an image")
    await answerWith(setup, [shotReply(1)])
    const result = await invoke(screenshotCreate, createArgs(), setup.ctx)
    expect(result).toMatchObject({ folder: null, manifest: null, files: [] })
    expect(result.not_run.map(({ reason }) => reason)).toEqual(["screenshot_failed"])
    expect(await pathExists(setup.outputDir)).toBe(false)
  })

  test.each(CASES)("%s is screenshot_failed, and nothing of it is saved", async (_, prepare, detail) => {
    const setup = await screenshotSetup()
    const step = await prepare(setup)
    await setup.host.leave("shot-2.png", pngOf("two"))
    await answerWith(setup, [loadReply(1, { steps: step === undefined ? [] : [step] }), shotReply(2)])
    const result = await invoke(screenshotCreate, pagesNamed("one", "two"), setup.ctx)
    expect(result.files.map(({ page }) => page)).toEqual(["two"])
    expect(result.not_run).toEqual([
      { reason: "screenshot_failed", page: "one", viewport: "1280x800", color_scheme: "light", detail },
    ])
    expect(await namesIn(join(setup.outputDir, "screenshots", STAMP))).toEqual([
      "screenshots.json",
      "two-1280x800-light.png",
    ])
  })
})
