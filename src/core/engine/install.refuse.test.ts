import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, readdir, rm, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { isToolError } from "../errors"
import { emptyPathEnv, failure, installSetup, removeTempDirs, tempDir, type InstallSetup } from "./engine.testing"
import { installEngine } from "./install"
import { enginePaths } from "./state"

afterEach(removeTempDirs)

/** What a refused call must leave: nothing run and no directory made. */
async function expectNothingDone(setup: InstallSetup): Promise<void> {
  expect(await setup.fake.npmCalls()).toEqual([])
  expect(await setup.fake.nodeCalls()).toEqual([])
  expect(await failure(stat(setup.options.stateDir))).toBeDefined()
}

describe("installEngine refuses a platform", () => {
  test.each([
    { os: "win32", arch: "x64" },
    { os: "darwin", arch: "ia32" },
    { os: "linux", arch: "riscv64" },
    { os: "freebsd", arch: "arm64" },
    { os: "linux", arch: "x64", glibc: false },
  ])("before anything is read, made or run: %j", async (platform) => {
    const setup = await installSetup()
    const error = await failure(installEngine({ ...setup.options, platform }))
    expect(isToolError(error) && error.code).toBe("not_found")
    expect(isToolError(error) && error.details).toEqual({ os: platform.os, arch: platform.arch })
    expect((error as Error).message).toContain("no browser build for")
    expect((error as Error).message).toContain("macOS and for Linux with glibc, on arm64 and x64")
    await expectNothingDone(setup)
  })

  test("a relative state directory is refused too", async () => {
    const setup = await installSetup()
    const error = await failure(installEngine({ ...setup.options, stateDir: "state" }))
    expect(isToolError(error) && error.code).toBe("invalid_argument")
    expect(await setup.fake.npmCalls()).toEqual([])
  })
})

describe("installEngine refuses its arguments", () => {
  test("a Node that is not an absolute path to a file that can be run", async () => {
    const setup = await installSetup()
    const notRunnable = join(await tempDir(), "node")
    await writeFile(notRunnable, "#!/bin/sh\n")
    await chmod(notRunnable, 0o644)
    for (const node of ["node", join(await tempDir(), "absent"), await tempDir(), notRunnable]) {
      const error = await failure(installEngine({ ...setup.options, node }))
      expect(isToolError(error) && error.code).toBe("invalid_argument")
      expect((error as Error).message).toContain("Node executable")
    }
    await expectNothingDone(setup)
  })

  test.each(["package.json", "package-lock.json"])("a pin directory without %s", async (name) => {
    const setup = await installSetup()
    await rm(join(setup.options.pinDir, name))
    const error = await failure(installEngine(setup.options))
    expect(isToolError(error) && error.code).toBe("internal_error")
    expect((error as Error).message).toContain(join(setup.options.pinDir, name))
    await expectNothingDone(setup)
  })

  test("a pin file that is a directory", async () => {
    const setup = await installSetup()
    await rm(join(setup.options.pinDir, "package-lock.json"))
    await mkdir(join(setup.options.pinDir, "package-lock.json"))
    const error = await failure(installEngine(setup.options))
    expect(isToolError(error) && error.code).toBe("internal_error")
    await expectNothingDone(setup)
  })
})

describe("installEngine refuses what it cannot run or write", () => {
  test("a PATH without npm says where npm comes from, and makes nothing", async () => {
    const setup = await installSetup()
    const error = await failure(installEngine({ ...setup.options, env: await emptyPathEnv() }))
    expect(isToolError(error) && error.code).toBe("not_found")
    expect(isToolError(error) && error.details).toEqual({ program: "npm" })
    expect((error as Error).message).toBe(
      "npm was not found on PATH. It comes with Node.js; install it and run the command again.",
    )
    expect((error as Error & { cause?: unknown }).cause).toBeDefined()
    expect(await failure(stat(setup.options.stateDir))).toBeDefined()
  })

  test("an engine directory that is a symlink is not followed", async () => {
    const setup = await installSetup()
    const target = await tempDir()
    const { stateDir } = setup.options
    await mkdir(stateDir)
    await symlink(target, enginePaths(stateDir).dir)
    const error = await failure(installEngine(setup.options))
    expect(isToolError(error) && error.code).toBe("invalid_argument")
    expect((error as Error).message).toContain("a symlink is not followed")
    expect(await readdir(target)).toEqual([])
    expect((await setup.fake.npmCalls()).map((call) => call.args)).toEqual([["--version"]])
    expect(await setup.fake.nodeCalls()).toEqual([])
  })

  test("a state root that is a symlink is not followed", async () => {
    const setup = await installSetup()
    const target = await tempDir()
    await symlink(target, setup.options.stateDir)
    const error = await failure(installEngine(setup.options))
    expect(isToolError(error) && error.code).toBe("invalid_argument")
    expect(await readdir(target)).toEqual([])
  })
})
