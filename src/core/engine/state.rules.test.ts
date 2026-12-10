import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir, writeReadyEngine } from "./engine.testing"
import { BROWSER_REVISION, LIBRARY_VERSION, RULES_VERSION } from "./pin"
import { MANIFEST_FILE, enginePaths, readEngineState } from "./state"

afterEach(removeTempDirs)

const LINUX_X64 = { os: "linux", arch: "x64" }

/** A ready engine for `LINUX_X64` in a new state directory, and the paths it is laid out under. */
async function readyEngine() {
  const stateDir = await tempDir()
  const record = await writeReadyEngine(stateDir, LINUX_X64)
  return { stateDir, record, paths: enginePaths(stateDir) }
}

describe("readEngineState of the accessibility rules", () => {
  test("is a record mismatch for a record of the earlier shape", async () => {
    const { stateDir, record, paths } = await readyEngine()
    const { rules: _rules, ...earlier } = record
    await writeFile(paths.record, JSON.stringify({ ...earlier, record_version: 1 }))
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({ status: "mismatch", reason: "record" })
  })

  test.each([{ name: "other" }, { version: "4.0.0" }])(
    "is a rules mismatch when the record names other rules: %j",
    async (change) => {
      const { stateDir, record, paths } = await readyEngine()
      await writeFile(paths.record, JSON.stringify({ ...record, rules: { ...record.rules, ...change } }))
      expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
        status: "mismatch",
        reason: "rules",
        library_version: LIBRARY_VERSION,
        rules_version: RULES_VERSION,
      })
    },
  )

  test.each([
    ["is of another version", JSON.stringify({ version: "4.0.0" }), "4.0.0"],
    ["has no version", "{}", null],
    ["is not JSON", "{", null],
  ])("is a rules mismatch when the installed rules' manifest %s", async (_, text, found) => {
    const { stateDir, paths } = await readyEngine()
    await writeFile(join(paths.rules, MANIFEST_FILE), text)
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "rules",
      rules_version: found,
      browser_revision: BROWSER_REVISION,
    })
  })

  test("is a rules mismatch when the rules are gone", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(paths.rules, { recursive: true })
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "rules",
      rules_version: null,
    })
  })

  test("is a rules mismatch when the script is missing", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(paths.rulesScript)
    expect(await readEngineState(stateDir, LINUX_X64)).toMatchObject({
      status: "mismatch",
      reason: "rules",
      rules_version: RULES_VERSION,
    })
  })

  test("is a rules mismatch when the script is a directory", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(paths.rulesScript)
    await mkdir(paths.rulesScript)
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("rules")
  })

  test("is a rules mismatch when the script cannot be read", async () => {
    const { stateDir, paths } = await readyEngine()
    await chmod(paths.rulesScript, 0o000)
    // A process that may read any file, such as root, still reads it.
    if (process.getuid?.() === 0) return
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("rules")
  })

  test("names the library before the rules, and the rules before the browser", async () => {
    const { stateDir, paths } = await readyEngine()
    await rm(join(paths.browser, "INSTALLATION_COMPLETE"))
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("browser")
    await writeFile(join(paths.rules, MANIFEST_FILE), JSON.stringify({ version: "4.0.0" }))
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("rules")
    await writeFile(join(paths.library, MANIFEST_FILE), JSON.stringify({ version: "1.0.0" }))
    expect((await readEngineState(stateDir, LINUX_X64)).reason).toBe("library")
  })
})
