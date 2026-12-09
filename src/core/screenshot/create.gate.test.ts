import { afterEach, describe, expect, test } from "bun:test"
import { symlink } from "node:fs/promises"
import { dirname, join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { HOME_URL, PHONE } from "../page/check.testing"
import { editRecord, pathExists, removeRecord, toolError, TEST_CLI } from "../page/load.testing"
import { MAX_LOADS } from "../page/protocol"
import { invoke } from "../tool"
import { screenshotCreate } from "./create"
import { createArgs, screenshotSetup, type ScreenshotSetup } from "./screenshot.testing"

afterEach(removeTempDirs)

const FORBIDDEN_OUTPUT =
  "The output_dir setting names a directory the tools keep their own files in, one inside it, or one that holds it; set it to another directory."

/** Calls the gate as the entry points do, with the call's arguments, and says what it refused with. */
async function gateOf(setup: ScreenshotSetup, args = createArgs(), outputDir: string | null = setup.outputDir) {
  const { outputDir: _, ...rest } = setup.ctx
  const ctx = outputDir === null ? rest : { ...rest, outputDir }
  return toolError(Promise.resolve().then(() => screenshotCreate.gate!(args, ctx)))
}

describe("the gate refuses the plan and the request", () => {
  test("a repeated page name, a viewport that is none, and a URL that is none are invalid_argument", async () => {
    const setup = await screenshotSetup()
    const twice = {
      pages: [
        { name: "home", url: HOME_URL },
        { name: "home", url: HOME_URL },
      ],
    }
    expect((await gateOf(setup, createArgs(twice))).code).toBe("invalid_argument")
    expect((await gateOf(setup, createArgs({ viewports: ["big"] }))).message).toContain('"big" is not a viewport')
    const file = createArgs({ pages: [{ name: "home", url: "file:///etc/hosts" }] })
    expect((await gateOf(setup, file)).code).toBe("invalid_argument")
  })

  test("more loads than a call makes is invalid_argument", async () => {
    const setup = await screenshotSetup()
    const pages = Array.from({ length: 7 }, (_, index) => ({ name: `page-${index}`, url: HOME_URL }))
    const error = await gateOf(setup, createArgs({ pages, viewports: ["1280x800", PHONE, "800x600", "1024x768"] }))
    expect(error.code).toBe("invalid_argument")
    expect(error.details).toMatchObject({ max: MAX_LOADS })
  })

  test("a host outside page_hosts is forbidden with host_not_allowed", async () => {
    const setup = await screenshotSetup()
    const error = await gateOf(setup, createArgs({ pages: [{ name: "away", url: "http://example.com/" }] }))
    expect(error.code).toBe("forbidden")
    expect(error.details).toMatchObject({ reason: "host_not_allowed", host: "example.com" })
  })
})

describe("the gate refuses the output directory", () => {
  test("one the context does not have, or has as a relative path, is internal_error", async () => {
    const setup = await screenshotSetup()
    expect((await gateOf(setup, createArgs(), null)).code).toBe("internal_error")
    expect((await gateOf(setup, createArgs(), "out")).code).toBe("internal_error")
  })

  test("the state directory, one inside it, the install directory and one inside it are forbidden", async () => {
    const setup = await screenshotSetup()
    for (const dir of [
      setup.stateDir,
      join(setup.stateDir, "new", "deeper"),
      setup.ownDir,
      join(setup.ownDir, "dist"),
    ]) {
      const error = await gateOf(setup, createArgs(), dir)
      expect(error.code).toBe("forbidden")
      expect(error.message).toBe(FORBIDDEN_OUTPUT)
      expect(error.details).toEqual({ setting: "output_dir" })
    }
  })

  test("a directory that holds the state directory or the install directory is forbidden", async () => {
    const setup = await screenshotSetup()
    for (const dir of [dirname(setup.stateDir), dirname(setup.ownDir)]) {
      expect((await gateOf(setup, createArgs(), dir)).code).toBe("forbidden")
    }
  })

  test("is judged through a link in the part that exists", async () => {
    const setup = await screenshotSetup()
    const link = join(await tempDir(), "link")
    await symlink(setup.stateDir, link)
    expect((await gateOf(setup, createArgs(), join(link, "new"))).code).toBe("forbidden")
  })

  test("a directory that does not exist yet under a fine parent is allowed, and nothing is made", async () => {
    const setup = await screenshotSetup()
    const outputDir = join(await tempDir(), "not", "yet")
    await screenshotCreate.gate!(createArgs(), { ...setup.ctx, outputDir })
    expect(await pathExists(outputDir)).toBe(false)
    expect(await setup.host.calls()).toBe(0)
  })
})

describe("the gate refuses a browser that cannot be used", () => {
  const install = (setup: ScreenshotSetup) => `'${TEST_CLI}' engine install --state-dir '${setup.stateDir}'`

  test("a missing one is not_found with the command that installs it", async () => {
    const setup = await screenshotSetup()
    await removeRecord(setup)
    const error = await gateOf(setup)
    expect(error.code).toBe("not_found")
    expect(error.message).toBe(`The browser the page tools use is not installed. Install it: ${install(setup)}.`)
    expect(error.details).toEqual({ action: "engine_install", engine_status: "missing", command: install(setup) })
  })

  test("one that is not the pinned one is not_found with the same command", async () => {
    const setup = await screenshotSetup()
    await editRecord(setup, { os: "plan9" })
    const error = await gateOf(setup)
    expect(error.code).toBe("not_found")
    expect(error.message).toContain("is not the one this release pins")
    expect(error.details).toEqual({ action: "engine_install", engine_status: "mismatch", command: install(setup) })
  })
})

describe("the gate's order", () => {
  test("the plan comes before the output directory, and that before the browser", async () => {
    const setup = await screenshotSetup()
    await removeRecord(setup)
    const bad = createArgs({ viewports: ["big"] })
    expect((await gateOf(setup, bad, setup.stateDir)).code).toBe("invalid_argument")
    expect((await gateOf(setup, createArgs(), setup.stateDir)).code).toBe("forbidden")
    expect((await gateOf(setup, createArgs(), "out")).code).toBe("internal_error")
    expect((await gateOf(setup)).code).toBe("not_found")
  })

  test("a refusal starts no driver and makes nothing, through invoke", async () => {
    const setup = await screenshotSetup()
    await removeRecord(setup)
    expect((await toolError(invoke(screenshotCreate, createArgs(), setup.ctx))).code).toBe("not_found")
    expect(await setup.host.calls()).toBe(0)
    expect(await pathExists(setup.outputDir)).toBe(false)
  })
})
