import { afterEach, describe, expect, test } from "bun:test"
import { stat } from "node:fs/promises"
import { isToolError } from "../errors"
import { failure, installSetup, removeTempDirs, TEST_PLATFORM, type InstallSetup } from "./engine.testing"
import { installEngine } from "./install"
import { BROWSER_REVISION, BROWSER_VERSION, LIBRARY_VERSION, RULES_NAME, RULES_VERSION } from "./pin"
import { RULES_SCRIPT_FILE, enginePaths, readEngineState } from "./state"

afterEach(removeTempDirs)

const PINNED = {
  library_version: LIBRARY_VERSION,
  browser_revision: BROWSER_REVISION,
  browser_version: BROWSER_VERSION,
}

/** Installs and returns what it rejects with, after checking it left no record and so reads as missing. */
async function failedInstall(setup: InstallSetup): Promise<Error & { code?: string }> {
  const error = await failure(installEngine(setup.options))
  expect(isToolError(error)).toBe(true)
  expect(await failure(stat(enginePaths(setup.options.stateDir).record))).toBeDefined()
  expect((await readEngineState(setup.options.stateDir, TEST_PLATFORM)).status).toBe("missing")
  return error as Error & { code?: string }
}

describe("installEngine fails with the program's own words", () => {
  test("when npm ci fails, with npm's last line, and runs no browser", async () => {
    const setup = await installSetup()
    await setup.fake.set("fail-ci", "npm warn first\nnpm error network is down\n")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe("npm failed (exit 1): npm error network is down")
    expect(await setup.fake.nodeCalls()).toEqual([])
  })

  test("when the browser installer fails", async () => {
    const setup = await installSetup()
    await setup.fake.set("fail-installer", "Downloading\nFailed to download the build\n")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe("The browser installer failed (exit 1): Failed to download the build")
    expect(await setup.fake.nodeCalls()).toHaveLength(1)
  })

  test("when the installer finishes without marking the pinned build whole", async () => {
    const setup = await installSetup()
    await setup.fake.set("skip-marker")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain("finished without installing the pinned build")
    expect(await setup.fake.nodeCalls()).toHaveLength(1)
  })

  test("when the browser does not start, with its own first error line and the hint about system libraries", async () => {
    const setup = await installSetup()
    const shell =
      "/state/engine/browsers/chromium_headless_shell-1/chrome-headless-shell-linux-arm64/chrome-headless-shell"
    const missing = "error while loading shared libraries: libglib-2.0.so.0: cannot open shared object file"
    // What Node prints of the start's uncaught error: the library's message, its browser logs and call log, and last
    // Node's version, which says nothing of the cause.
    const stderr = [
      "node:internal/modules/run_main:107",
      "    triggerUncaughtException(",
      "    ^",
      "",
      "browserType.launch: Target page, context or browser has been closed",
      "Browser logs:",
      "",
      `<launching> ${shell} --headless`,
      "<launched> pid=105",
      `[pid=105][err] ${shell}: ${missing}`,
      "Call log:",
      `  - [pid=105][err] ${shell}: ${missing}`,
      "  - [pid=105] <process did exit: exitCode=127, signal=null>",
      "",
      "Node.js v24.22.1",
      "",
    ].join("\n")
    await setup.fake.set("fail-start", stderr)
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain(`The browser failed (exit 1): ${missing}.`)
    expect(error.message).toEndWith(
      "If a system library is missing, the browser's message names it; install it with the system's package manager.",
    )
    expect(isToolError(error) && error.details).toEqual({ program: "The browser", exit_code: 1 })
  })

  test("when the browser does not start and says nothing itself, with the library's message", async () => {
    const setup = await installSetup()
    const launch = "browserType.launch: Executable doesn't exist at /state/engine/browsers/chrome-headless-shell"
    await setup.fake.set("fail-start", `node:internal/modules/run_main:107\n\n${launch}\n\nNode.js v24.22.1\n`)
    const error = await failedInstall(setup)
    expect(error.message).toContain(`The browser failed (exit 1): ${launch}.`)
  })

  test("when the browser could not set up its sandbox, with what to do about it", async () => {
    const setup = await installSetup()
    const log = "browserType.launch: Target closed\nChromium sandboxing failed!\n================================\n"
    await setup.fake.set("fail-start", log)
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(
      "The browser could not set up its sandbox. Run the install as a user who is not root, and where the system restricts user namespaces (on Ubuntu 23.10 and later, kernel.apparmor_restrict_unprivileged_userns) lift the restriction; or turn on the no_browser_sandbox setting, for the install and for the tools alike, which starts it without one.",
    )
    expect(isToolError(error) && error.details).toEqual({ program: "The browser", exit_code: 1 })
  })
})

describe("installEngine refuses what is not the pin", () => {
  test.each([
    ["library-version", "1.65.3", { library_version: "1.65.3" }],
    ["browser-revision", "9999", { browser_revision: "9999" }],
    ["browser-version", "160.0.0.0", { browser_version: "160.0.0.0" }],
  ] as const)("a library whose %s is %s, before any browser is fetched", async (setting, value, found) => {
    const setup = await installSetup()
    await setup.fake.set(setting, value)
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain("not the one this release pins")
    expect(isToolError(error) && error.details).toEqual({ found: { ...PINNED, ...found }, pinned: PINNED })
    expect(await setup.fake.nodeCalls()).toEqual([])
  })

  test("rules of another version, naming both, before any browser is fetched", async () => {
    const setup = await installSetup()
    await setup.fake.set("rules-version", "4.0.0")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(
      `The installed accessibility rules are not the ones this release pins: found ${RULES_NAME} 4.0.0, pinned ${RULES_NAME} ${RULES_VERSION}.`,
    )
    expect(isToolError(error) && error.details).toEqual({
      found: { rules_version: "4.0.0" },
      pinned: { rules_version: RULES_VERSION },
    })
    expect(await setup.fake.nodeCalls()).toEqual([])
  })

  test("rules without their script, before any browser is fetched", async () => {
    const setup = await installSetup()
    await setup.fake.set("skip-rules-script")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(
      `The installed accessibility rules hold no script to run: ${RULES_SCRIPT_FILE} is missing.`,
    )
    expect(await setup.fake.nodeCalls()).toEqual([])
  })

  test("a browser that reports another version, naming both", async () => {
    const setup = await installSetup()
    await setup.fake.set("start-version", "160.0.0.0")
    const error = await failedInstall(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toContain(`160.0.0.0, but this release pins ${BROWSER_VERSION}`)
    expect(isToolError(error) && error.details).toEqual({
      found: { browser_version: "160.0.0.0" },
      pinned: { browser_version: BROWSER_VERSION },
    })
  })

  test.each(["not JSON", "[]", '{"version":160}', ""])(
    "a browser that prints %j instead of its version",
    async (output) => {
      const setup = await installSetup()
      await setup.fake.set("start-output", output)
      const error = await failedInstall(setup)
      expect(error.code).toBe("upstream_error")
      expect(error.message).toContain("did not report its version")
    },
  )
})
