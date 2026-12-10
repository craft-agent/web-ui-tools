import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { toolError } from "../page/load.testing"
import { invoke } from "../tool"
import { screenshotCreate } from "./create"
import { SCREENSHOTS_FOLDER, clock, makeFolder } from "./folder"
import {
  AT,
  STAMP,
  answerShots,
  createArgs,
  namesIn,
  restoreClock,
  screenshotSetup,
  setClock,
} from "./screenshot.testing"

beforeEach(() => setClock(AT))
afterEach(async () => {
  restoreClock()
  await removeTempDirs()
})

const NOT_PLAIN = "The folder for this kind of file is not a plain directory directly inside the output_dir directory."

describe("the screenshots folder", () => {
  test("a link to another directory is forbidden, and nothing is written through it", async () => {
    const setup = await screenshotSetup()
    const elsewhere = await tempDir()
    await mkdir(setup.outputDir)
    await symlink(elsewhere, join(setup.outputDir, "screenshots"))
    await answerShots(setup, 1)
    const error = await toolError(invoke(screenshotCreate, createArgs(), setup.ctx))
    expect(error.code).toBe("forbidden")
    expect(error.message).toBe(NOT_PLAIN)
    expect(await namesIn(elsewhere)).toEqual([])
    expect(await namesIn(setup.outputDir)).toEqual(["screenshots"])
  })

  test("a file in its place is forbidden too", async () => {
    const setup = await screenshotSetup()
    await mkdir(setup.outputDir)
    await writeFile(join(setup.outputDir, "screenshots"), "a file")
    await answerShots(setup, 1)
    expect((await toolError(invoke(screenshotCreate, createArgs(), setup.ctx))).message).toBe(NOT_PLAIN)
  })

  test("one that is there is used as it is, and the call's folder goes into it", async () => {
    const setup = await screenshotSetup()
    const screenshots = join(setup.outputDir, "screenshots")
    await mkdir(screenshots, { recursive: true, mode: 0o755 })
    await mkdir(join(screenshots, "earlier"))
    await answerShots(setup, 1)
    const result = await invoke(screenshotCreate, createArgs(), setup.ctx)
    expect(await namesIn(screenshots)).toEqual([STAMP, "earlier"])
    expect((await stat(screenshots)).mode & 0o777).toBe(0o755)
    expect(result.folder).toBe(join(screenshots, STAMP))
  })

  test("names taken from <time> to <time>-99 leave no name for the call: internal_error, nothing made", async () => {
    const setup = await screenshotSetup()
    const screenshots = join(setup.outputDir, "screenshots")
    await mkdir(join(screenshots, STAMP), { recursive: true })
    for (let number = 2; number <= 99; number++) await mkdir(join(screenshots, `${STAMP}-${number}`))
    await answerShots(setup, 1)
    const error = await toolError(invoke(screenshotCreate, createArgs(), setup.ctx))
    expect(error.code).toBe("internal_error")
    expect(await namesIn(screenshots)).toHaveLength(99)
    expect(await namesIn(join(screenshots, STAMP))).toEqual([])
  })
})

describe("the output directory once it exists", () => {
  test("is checked again: a link to the state directory is forbidden and nothing is made inside it", async () => {
    const setup = await screenshotSetup()
    const link = join(await tempDir(), "link")
    await symlink(setup.stateDir, link)
    const error = await toolError(makeFolder(link, setup.ctx, clock.now(), SCREENSHOTS_FOLDER))
    expect(error.code).toBe("forbidden")
    expect(error.details).toEqual({ setting: "output_dir" })
    expect(await namesIn(setup.stateDir)).not.toContain("screenshots")
  })
})
