import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { arch, platform } from "node:os"
import { join } from "node:path"
import { removeTempDirs, tempDir, writeReadyEngine } from "./engine.testing"
import { BROWSER_REVISION, BROWSER_VERSION, LIBRARY_VERSION, RULES_VERSION } from "./pin"
import { currentPlatform, enginePaths, readEngineState, type EngineRecord } from "./state"

afterEach(removeTempDirs)

const LINUX_X64 = { os: "linux", arch: "x64" }

/** A ready engine for `LINUX_X64` in a new state directory, and the paths it is laid out under. */
async function readyEngine() {
  const stateDir = await tempDir()
  const record = await writeReadyEngine(stateDir, LINUX_X64)
  return { stateDir, record, paths: enginePaths(stateDir) }
}

describe("enginePaths", () => {
  test("puts everything under the absolute state root's engine directory", () => {
    expect(enginePaths("/state")).toEqual({
      dir: "/state/engine",
      manifest: "/state/engine/package.json",
      lock: "/state/engine/package-lock.json",
      library: "/state/engine/node_modules/playwright-core",
      rules: "/state/engine/node_modules/axe-core",
      rulesScript: "/state/engine/node_modules/axe-core/axe.min.js",
      browsers: "/state/engine/browsers",
      browser: `/state/engine/browsers/chromium_headless_shell-${BROWSER_REVISION}`,
      record: "/state/engine/engine.json",
    })
    expect(() => enginePaths("relative")).toThrow("State directory must be absolute")
  })

  test("currentPlatform is this machine's, without a C library", () => {
    expect(currentPlatform()).toEqual({ os: platform(), arch: arch() })
  })
})

describe("readEngineState", () => {
  test("is missing, with nothing found, and creates nothing when there is no record", async () => {
    const stateDir = await tempDir()
    expect(await readEngineState(stateDir, LINUX_X64)).toEqual({
      status: "missing",
      dir: enginePaths(stateDir).dir,
      library_version: null,
      rules_version: null,
      browser_revision: null,
      browser_version: null,
      node: null,
    })
    expect(await readdir(stateDir)).toEqual([])
  })

  test("is missing when the record cannot be read", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(paths.record)
    await mkdir(paths.record)
    expect((await readEngineState(stateDir, LINUX_X64)).status).toBe("missing")
  })

  test("is ready with what was found, and has no reason", async () => {
    const { stateDir, record, paths } = await readyEngine()
    const state = await readEngineState(stateDir, LINUX_X64)
    expect(state).toEqual({
      status: "ready",
      dir: paths.dir,
      library_version: LIBRARY_VERSION,
      rules_version: RULES_VERSION,
      browser_revision: BROWSER_REVISION,
      browser_version: BROWSER_VERSION,
      node: record.node,
    })
    expect("reason" in state).toBe(false)
  })

  test("reads a record that carries a key it does not know", async () => {
    const { stateDir, record, paths } = await readyEngine()
    await writeFile(paths.record, JSON.stringify({ ...record, written_by: "a later release" }))
    expect((await readEngineState(stateDir, LINUX_X64)).status).toBe("ready")
  })

  test.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["an array", "[]"],
    ["a number", "1"],
  ])("is a record mismatch when the record is %s", async (_, text) => {
    const { stateDir, paths } = await readyEngine()
    await writeFile(paths.record, text)
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "record",
      library_version: null,
      rules_version: null,
      browser_revision: null,
      browser_version: null,
      node: null,
    })
  })

  test.each([
    { record_version: 1 },
    { record_version: 3 },
    { record_version: undefined },
    { library: undefined },
    { library: { name: "playwright-core" } },
    { rules: undefined },
    { rules: { name: "axe-core" } },
    { browser: { name: "x", revision: 1255, version: "1" } },
    { node: 3 },
    { os: undefined },
    { arch: ["x64"] },
  ])("is a record mismatch when the record is of another shape: %j", async (change) => {
    const { stateDir, record, paths } = await readyEngine()
    await writeFile(paths.record, JSON.stringify({ ...record, ...change }))
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({ status: "mismatch", reason: "record" })
  })

  test.each([{ name: "other" }, { version: "1.0.0" }])(
    "is a library mismatch when the record names another library: %j",
    async (change) => {
      const { stateDir, record, paths } = await readyEngine()
      await writeFile(paths.record, JSON.stringify({ ...record, library: { ...record.library, ...change } }))
      expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({ status: "mismatch", reason: "library" })
    },
  )

  test.each([
    ["is of another version", JSON.stringify({ version: "1.0.0" }), "1.0.0"],
    ["has no version", "{}", null],
    ["is not JSON", "{", null],
  ])("is a library mismatch when the installed library %s", async (_, text, found) => {
    const { stateDir, paths } = await readyEngine()
    await writeFile(join(paths.library, "package.json"), text)
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "library",
      library_version: found,
      browser_revision: BROWSER_REVISION,
    })
  })

  test("is a library mismatch when the library is gone", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(paths.library, { recursive: true })
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "library",
      library_version: null,
    })
  })

  test.each([{ name: "chromium" }, { revision: "1" }, { version: "1.0.0.0" }])(
    "is a browser mismatch when the record names another build: %j",
    async (change) => {
      const { stateDir, record, paths } = await readyEngine()
      await writeFile(paths.record, JSON.stringify({ ...record, browser: { ...record.browser, ...change } }))
      expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
        status: "mismatch",
        reason: "browser",
        library_version: LIBRARY_VERSION,
      })
    },
  )

  test("is a browser mismatch when the installer did not finish", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(join(paths.browser, "INSTALLATION_COMPLETE"))
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({ status: "mismatch", reason: "browser" })
  })

  test("names the library first when the library and the browser both differ", async () => {
    const { stateDir, paths } = await readyEngine()
    await writeFile(join(paths.library, "package.json"), JSON.stringify({ version: "1.0.0" }))
    await rm(join(paths.browser, "INSTALLATION_COMPLETE"))
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("library")
  })

  test("compares the platform it is given, and this machine's without one", async () => {
    const { stateDir, record } = await readyEngine()
    expect(await readEngineState(stateDir, { os: "linux", arch: "arm64" })).toMatchObject({
      status: "mismatch",
      reason: "platform",
      node: record.node,
    })
    expect((await readEngineState(stateDir, { os: "darwin", arch: "x64" })).reason).toBe("platform")
    const here = await tempDir()
    await writeReadyEngine(here, { os: "plan9", arch: "mips" })
    expect((await readEngineState(here)).reason).toBe("platform")
    const same = await tempDir()
    await writeReadyEngine(same)
    expect((await readEngineState(same)).status).toBe("ready")
  })

  test.each([
    ["is relative", (): string | Promise<string> => "node"],
    ["is gone", (record: EngineRecord): string | Promise<string> => `${record.node}.gone`],
    ["is a directory", (): string | Promise<string> => tempDir()],
  ])("is a node mismatch when the record's node %s", async (_, nodeOf) => {
    const { stateDir, record, paths } = await readyEngine()
    const node = await nodeOf(record)
    await writeFile(paths.record, JSON.stringify({ ...record, node }))
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({ status: "mismatch", reason: "node", node })
  })

  test("is a node mismatch when the record's node cannot be run", async () => {
    const { stateDir, record } = await readyEngine()
    await chmod(record.node, 0o644)
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("node")
  })

  test("follows a symlink to a Node that can be run, and not one that leads nowhere", async () => {
    const { stateDir, record, paths } = await readyEngine()
    const link = join(await tempDir(), "node-link")
    await symlink(record.node, link)
    await writeFile(paths.record, JSON.stringify({ ...record, node: link }))
    expect((await readEngineState(stateDir, LINUX_X64)).status).toBe("ready")
    await rm(record.node)
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("node")
  })
})
