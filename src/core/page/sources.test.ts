import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { removeTempDirs, tempDir, writeReadyEngine } from "../engine/engine.testing"
import { enginePaths } from "../engine/state"
import { toolError } from "./load.testing"
import { isEngineSource, placeholderSources, readSources } from "./sources"

afterEach(removeTempDirs)

const COMMAND = "demo install"

/** The paths of an engine laid out as an install leaves it. */
async function readyPaths() {
  const stateDir = await tempDir()
  await writeReadyEngine(stateDir)
  return enginePaths(stateDir)
}

describe("isEngineSource", () => {
  test.each([
    ["rules", true],
    ["constructor", false],
    ["toString", false],
    ["Rules", false],
    ["", false],
  ])("%p is a source: %p", (name, known) => {
    expect(isEngineSource(name)).toBe(known)
  })
})

describe("readSources", () => {
  test("gives the text of each named source, read as UTF-8, by its name", async () => {
    const paths = await readyPaths()
    await writeFile(paths.rulesScript, "window.axe = {} // 日本語 😀")
    expect(await readSources(["rules"], paths, COMMAND)).toEqual({ rules: "window.axe = {} // 日本語 😀" })
  })

  test("gives nothing for no name, and reads no file", async () => {
    const paths = await readyPaths()
    await rm(paths.rulesScript)
    expect(await readSources([], paths, COMMAND)).toEqual({})
  })

  test.each([
    ["holds nothing", (path: string) => writeFile(path, "")],
    ["is missing", (path: string) => rm(path)],
    [
      "is a directory",
      async (path: string) => {
        await rm(path)
        await mkdir(path)
      },
    ],
  ])("fails as an upstream_error that names the source and the command when the file %s", async (_, spoil) => {
    const paths = await readyPaths()
    await spoil(paths.rulesScript)
    const error = await toolError(readSources(["rules"], paths, COMMAND))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(`The engine's rules could not be read. Install the engine again: ${COMMAND}.`)
    expect(error.details).toEqual({ source: "rules", command: COMMAND })
  })
})

describe("placeholderSources", () => {
  test("gives a text of one character for each name, and none for no names", () => {
    expect(placeholderSources(["rules"])).toEqual({ rules: "-" })
    expect(placeholderSources([])).toEqual({})
    expect(placeholderSources(undefined)).toEqual({})
  })
})
