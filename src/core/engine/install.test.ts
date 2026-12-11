import { afterEach, describe, expect, test } from "bun:test"
import { chmod, readFile, readdir, stat } from "node:fs/promises"
import { join } from "node:path"
import { isAbortError } from "../errors"
import { failure, installSetup, removeTempDirs, TEST_PLATFORM } from "./engine.testing"
import { installEngine } from "./install"
import {
  BROWSER_NAME,
  BROWSER_REVISION,
  BROWSER_VERSION,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
} from "./pin"
import { enginePaths, readEngineState } from "./state"

afterEach(removeTempDirs)

async function mode(path: string): Promise<number> {
  return (await stat(path)).mode & 0o777
}

describe("installEngine", () => {
  test("installs, records last and returns the ready state", async () => {
    const { fake, options } = await installSetup()
    const progress: string[] = []
    const paths = enginePaths(options.stateDir)
    const state = await installEngine({ ...options, progress: (message) => progress.push(message) })
    expect(state).toEqual({
      status: "ready",
      dir: paths.dir,
      library_version: LIBRARY_VERSION,
      rules_version: RULES_VERSION,
      browser_revision: BROWSER_REVISION,
      browser_version: BROWSER_VERSION,
      node: fake.node,
    })
    expect(progress).toEqual([
      `Installing ${LIBRARY_NAME} ${LIBRARY_VERSION} and ${RULES_NAME} ${RULES_VERSION} from the pinned lockfile…`,
      `Installing Chromium headless shell ${BROWSER_VERSION}…`,
      "Starting the browser once…",
    ])
    expect(await readEngineState(options.stateDir, TEST_PLATFORM)).toEqual(state)
  })

  test("writes the record as indented JSON, privately, and leaves nothing else behind", async () => {
    const { fake, options } = await installSetup()
    const paths = enginePaths(options.stateDir)
    await installEngine(options)
    const text = await readFile(paths.record, "utf8")
    expect(text).toEndWith("}\n")
    expect(text).toStartWith('{\n  "record_version": 2,\n')
    expect(JSON.parse(text)).toEqual({
      record_version: 2,
      library: { name: LIBRARY_NAME, version: LIBRARY_VERSION },
      rules: { name: RULES_NAME, version: RULES_VERSION },
      browser: { name: BROWSER_NAME, revision: BROWSER_REVISION, version: BROWSER_VERSION },
      node: fake.node,
      os: TEST_PLATFORM.os,
      arch: TEST_PLATFORM.arch,
    })
    expect(await mode(options.stateDir)).toBe(0o700)
    expect(await mode(paths.dir)).toBe(0o700)
    expect(await mode(paths.record)).toBe(0o600)
    expect((await readdir(paths.dir)).sort()).toEqual([
      "browsers",
      "engine.json",
      "node_modules",
      "package-lock.json",
      "package.json",
    ])
  })

  test("installs from copies of the package's own manifest and lockfile", async () => {
    const { options } = await installSetup()
    const paths = enginePaths(options.stateDir)
    await installEngine(options)
    expect(await readFile(paths.manifest, "utf8")).toBe(await readFile(join(options.pinDir, "package.json"), "utf8"))
    expect(await readFile(paths.lock, "utf8")).toBe(await readFile(join(options.pinDir, "package-lock.json"), "utf8"))
  })

  test("runs each program with its arguments, its directory and only the variables it was named for", async () => {
    const { fake, options } = await installSetup()
    const paths = enginePaths(options.stateDir)
    await installEngine(options)
    const base = { PATH: fake.env.PATH, HOME: fake.env.HOME, NO_COLOR: "1", TERM: "dumb" }
    const network = { ...base, HTTPS_PROXY: "https://proxy.example", SSL_CERT_FILE: "/cert.pem" }
    const browsersPath = { PLAYWRIGHT_BROWSERS_PATH: paths.browsers }

    const [version, ci] = await fake.npmCalls()
    expect(version?.args).toEqual(["--version"])
    expect(version?.env).toEqual(base)
    expect(ci).toEqual({
      args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
      cwd: paths.dir,
      env: network,
    })

    const [installer, start] = await fake.nodeCalls()
    expect(installer).toEqual({
      args: [join(paths.library, "cli.js"), "install", "--no-progress", BROWSER_NAME],
      cwd: paths.dir,
      env: { ...network, ...browsersPath },
    })
    expect(start).toEqual({
      args: ["--input-type=module", "-e", expect.stringContaining("chromium.launch"), paths.dir, "sandbox"],
      cwd: paths.dir,
      env: { ...base, ...browsersPath },
    })
  })

  test.each([
    [true, "sandbox"],
    [false, "no-sandbox"],
  ])("starts the browser once with sandbox %p as `%s`", async (sandbox, word) => {
    const { fake, options } = await installSetup()
    await installEngine({ ...options, sandbox })
    const [, start] = await fake.nodeCalls()
    expect(start?.args.slice(-1)).toEqual([word])
    expect(start?.args[2]).toContain(`chromiumSandbox: process.argv[2] === "sandbox"`)
  })

  test("accepts Linux with glibc, and installs for the platform it was given", async () => {
    const { options } = await installSetup()
    const platform = { os: "linux", arch: "x64", glibc: true }
    expect((await installEngine({ ...options, platform })).status).toBe("ready")
    expect(JSON.parse(await readFile(enginePaths(options.stateDir).record, "utf8"))).toMatchObject({
      os: "linux",
      arch: "x64",
    })
  })

  test("installs again over an engine, tightening its directories, and leaves it ready", async () => {
    const { fake, options } = await installSetup()
    const paths = enginePaths(options.stateDir)
    await installEngine(options)
    await chmod(options.stateDir, 0o755)
    await chmod(paths.dir, 0o755)
    expect((await installEngine(options)).status).toBe("ready")
    expect((await fake.npmCalls()).map((call) => call.args[0])).toEqual(["--version", "ci", "--version", "ci"])
    expect(await mode(options.stateDir)).toBe(0o700)
    expect(await mode(paths.dir)).toBe(0o700)
  })

  test.each(["fail-ci", "fail-installer", "fail-start"] as const)(
    "an install over a ready engine that stops at %s leaves it missing",
    async (setting) => {
      const { fake, options } = await installSetup()
      const paths = enginePaths(options.stateDir)
      await installEngine(options)
      expect((await readEngineState(options.stateDir, TEST_PLATFORM)).status).toBe("ready")
      await fake.set(setting, "error: stopped\n")
      expect(await failure(installEngine(options))).toBeInstanceOf(Error)
      expect(await failure(stat(paths.record))).toBeDefined()
      expect((await readEngineState(options.stateDir, TEST_PLATFORM)).status).toBe("missing")
    },
  )

  test("an aborted signal rejects with an AbortError before anything is made or run", async () => {
    const { fake, options } = await installSetup()
    const controller = new AbortController()
    controller.abort()
    const error = await failure(installEngine({ ...options, signal: controller.signal }))
    expect(isAbortError(error)).toBe(true)
    expect(await fake.npmCalls()).toEqual([])
    expect(await failure(stat(options.stateDir))).toBeDefined()
  })
})
