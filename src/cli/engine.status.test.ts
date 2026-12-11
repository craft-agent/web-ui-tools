import { afterEach, describe, expect, test } from "bun:test"
import { readdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
  BROWSER_REVISION,
  BROWSER_VERSION,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
  enginePaths,
  type EngineRecord,
} from "../core"
import { removeTempDirs, tempDir, writeBrowserExecutable, writeReadyEngine } from "../core/engine/engine.testing"
import { PROJECT } from "../project"
import { EXIT_FAILED, EXIT_OK } from "./cli"
import { STATE_DIR_FLAG } from "./command-args"
import { changeRecord } from "./engine.testing"
import { cli } from "./testing"

afterEach(removeTempDirs)

const INSTALL = `${PROJECT.cli} engine install`
const READY = `engine: ready (${LIBRARY_NAME} ${LIBRARY_VERSION}, Chromium headless shell ${BROWSER_VERSION}, ${RULES_NAME} ${RULES_VERSION})`
/** Where a build keeps the browser's executable, and under which name. */
const BUILD = { directory: "chrome-headless-shell-mac-arm64", name: "chrome-headless-shell" }

/** The `status` run for `stateDir` named by the flag, which the suggested command then repeats. */
function status(stateDir: string) {
  return cli(["engine", "status", STATE_DIR_FLAG, stateDir])
}

function reinstall(what: string, stateDir: string): string {
  return `engine: needs reinstall (${what})\nrun: ${INSTALL} ${STATE_DIR_FLAG} ${stateDir}\n`
}

describe("engine status", () => {
  test("reports ready with its directory, its browser's executable and its Node", async () => {
    const stateDir = await tempDir()
    const record = await writeReadyEngine(stateDir)
    const browser = await writeBrowserExecutable(stateDir, BUILD.directory, BUILD.name)
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toBe(
      `${READY}\ndirectory: ${enginePaths(stateDir).dir}\nbrowser: ${browser}\nnode: ${record.node}\n`,
    )
    expect(browser).toBe(join(enginePaths(stateDir).browser, BUILD.directory, BUILD.name))
    expect(run.stderr).toBe("")
  })

  test("reports ready, with no browser found, when the build holds no executable", async () => {
    const stateDir = await tempDir()
    const record = await writeReadyEngine(stateDir)
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toBe(
      `${READY}\ndirectory: ${enginePaths(stateDir).dir}\nbrowser: not found\nnode: ${record.node}\n`,
    )
    expect(run.stderr).toBe("")
  })

  test.each([false, true])("reports missing, retaining the explicit state flag (equals: %j)", async (equals) => {
    const stateDir = await tempDir()
    const args = equals ? [`${STATE_DIR_FLAG}=${stateDir}`] : [STATE_DIR_FLAG, stateDir]
    const run = await cli(["engine", "status", ...args])
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(`engine: not installed\nrun: ${INSTALL} ${STATE_DIR_FLAG} ${stateDir}\n`)
    expect(run.stderr).toBe("")
    expect(await readdir(stateDir)).toEqual([])
  })

  test("does not repeat an environment or default directory in the suggested command", async () => {
    const home = await tempDir()
    for (const env of [{ HOME: home }, { HOME: home, DEMO_STATE_DIR: join(home, "state") }]) {
      const run = await cli(["engine", "status"], "", { env })
      expect(run.code).toBe(EXIT_FAILED)
      expect(run.stdout).toBe(`engine: not installed\nrun: ${INSTALL}\n`)
    }
  })

  test("the flag wins and paths with spaces or quotes are shell-quoted", async () => {
    const root = await tempDir()
    const run = await cli(["engine", "status", STATE_DIR_FLAG, join(root, "it's here")], "", {
      env: { DEMO_STATE_DIR: join(root, "other") },
    })
    expect(run.stdout).toBe(`engine: not installed\nrun: ${INSTALL} ${STATE_DIR_FLAG} '${root}/it'\\''s here'\n`)
  })
})

describe("engine status of an engine that needs a reinstall", () => {
  async function readyEngine() {
    const stateDir = await tempDir()
    await writeReadyEngine(stateDir)
    return stateDir
  }

  function change(stateDir: string, edit: (record: EngineRecord) => void) {
    return changeRecord(stateDir, edit)
  }

  test("an unreadable record", async () => {
    const stateDir = await readyEngine()
    await writeFile(enginePaths(stateDir).record, "not json")
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall("its record is not one this release reads", stateDir))
  })

  test("a record an earlier release wrote", async () => {
    const stateDir = await readyEngine()
    await writeFile(enginePaths(stateDir).record, JSON.stringify({ record_version: 1 }))
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall("its record is not one this release reads", stateDir))
  })

  test("another rules version, or none", async () => {
    const stateDir = await readyEngine()
    const manifest = join(enginePaths(stateDir).rules, "package.json")
    await writeFile(manifest, JSON.stringify({ name: RULES_NAME, version: "4.0.0" }))
    expect((await status(stateDir)).stdout).toBe(
      reinstall(`found ${RULES_NAME} 4.0.0; this release pins ${RULES_VERSION}`, stateDir),
    )
    await rm(manifest)
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall(`found ${RULES_NAME} unknown; this release pins ${RULES_VERSION}`, stateDir))
  })

  test("another library version, or none", async () => {
    const stateDir = await readyEngine()
    const manifest = join(enginePaths(stateDir).library, "package.json")
    await writeFile(manifest, JSON.stringify({ name: LIBRARY_NAME, version: "0.0.1" }))
    expect((await status(stateDir)).stdout).toBe(
      reinstall(`found ${LIBRARY_NAME} 0.0.1; this release pins ${LIBRARY_VERSION}`, stateDir),
    )
    await rm(manifest)
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall(`found ${LIBRARY_NAME} unknown; this release pins ${LIBRARY_VERSION}`, stateDir))
  })

  test("another browser build", async () => {
    const stateDir = await readyEngine()
    await change(stateDir, (record) => {
      record.browser.version = "1.0.0.0"
      record.browser.revision = "1"
    })
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(
      reinstall(
        `found Chromium headless shell 1.0.0.0, revision 1; this release pins ${BROWSER_VERSION}, revision ${BROWSER_REVISION}`,
        stateDir,
      ),
    )
  })

  test("another platform", async () => {
    const stateDir = await tempDir()
    await writeReadyEngine(stateDir, { os: "plan9", arch: "mips" })
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall("it was installed on another platform", stateDir))
  })

  test("names no browser, even with an executable in the build", async () => {
    const stateDir = await tempDir()
    await writeReadyEngine(stateDir, { os: "plan9", arch: "mips" })
    await writeBrowserExecutable(stateDir, BUILD.directory, BUILD.name)
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall("it was installed on another platform", stateDir))
  })

  test("a Node that is gone", async () => {
    const stateDir = await readyEngine()
    const gone = join(await tempDir(), "node")
    await change(stateDir, (record) => (record.node = gone))
    const run = await status(stateDir)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe(reinstall(`the Node it was installed with is gone: ${gone}`, stateDir))
  })
})
