import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { failure, removeTempDirs, tempDir, writeBrowserExecutable, writeReadyEngine } from "./engine.testing"
import { enginePaths, findEngineBrowser } from "./state"

afterEach(removeTempDirs)

/** The name the library's builds give the browser's executable. */
const NAME = "chrome-headless-shell"
/** The directories two of the library's builds keep it in. */
const DIRECTORIES = ["chrome-headless-shell-mac-arm64", "chrome-headless-shell-linux64"]

/** A ready engine in a new state directory, whose build holds no executable yet. */
async function readyEngine() {
  const stateDir = await tempDir()
  await writeReadyEngine(stateDir)
  return { stateDir, paths: enginePaths(stateDir) }
}

describe("findEngineBrowser", () => {
  test.each(DIRECTORIES)("finds the executable in %s", async (directory) => {
    const { stateDir, paths } = await readyEngine()
    const path = await writeBrowserExecutable(stateDir, directory, NAME)
    expect(path).toBe(join(paths.browser, directory, NAME))
    expect(await findEngineBrowser(stateDir)).toBe(path)
  })

  test("is null, and creates nothing, when there is no engine", async () => {
    const stateDir = await tempDir()
    expect(await findEngineBrowser(stateDir)).toBeNull()
    expect(await readdir(stateDir)).toEqual([])
  })

  test("is null when the build's directory is missing", async () => {
    const { stateDir, paths } = await readyEngine()
    await writeBrowserExecutable(stateDir, DIRECTORIES[0], NAME)
    await rm(paths.browser, { recursive: true })
    expect(await findEngineBrowser(stateDir)).toBeNull()
  })

  test("is null when the file cannot be executed", async () => {
    const { stateDir } = await readyEngine()
    const path = await writeBrowserExecutable(stateDir, DIRECTORIES[0], NAME)
    await chmod(path, 0o644)
    expect(await findEngineBrowser(stateDir)).toBeNull()
  })

  test("is null when the build holds only other names", async () => {
    const { stateDir, paths } = await readyEngine()
    await writeBrowserExecutable(stateDir, DIRECTORIES[0], "chrome")
    await writeBrowserExecutable(stateDir, DIRECTORIES[1], "headless_shell")
    expect(await findEngineBrowser(stateDir)).toBeNull()
    // A directory of the executable's name is no executable.
    await mkdir(join(paths.browser, DIRECTORIES[1], NAME))
    expect(await findEngineBrowser(stateDir)).toBeNull()
  })

  test("looks one directory down in the build, no higher and no deeper", async () => {
    const { stateDir } = await readyEngine()
    await writeBrowserExecutable(stateDir, ".", NAME)
    await writeBrowserExecutable(stateDir, join(DIRECTORIES[0], "deeper"), NAME)
    expect(await findEngineBrowser(stateDir)).toBeNull()
  })

  test("takes the first in sorted order when two directories hold one", async () => {
    const { stateDir } = await readyEngine()
    await writeBrowserExecutable(stateDir, "b-build", NAME)
    const first = await writeBrowserExecutable(stateDir, "a-build", NAME)
    expect(await findEngineBrowser(stateDir)).toBe(first)
  })

  test("refuses a state directory that is not absolute", async () => {
    expect(await failure(findEngineBrowser("relative"))).toMatchObject({
      code: "invalid_argument",
      message: "State directory must be absolute.",
    })
  })
})
