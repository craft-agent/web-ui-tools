import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs, tempDir } from "../core/engine/engine.testing"
import { PROJECT } from "../project"
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE } from "./cli"
import { cli, json } from "./testing"

afterEach(removeTempDirs)

const USAGE = `${PROJECT.cli}: Use engine install [--state-dir <path>] [--no-browser-sandbox] or engine status [--state-dir <path>].\n`

describe("engine command line", () => {
  test.each([[[]], [["nope"]], [["constructor"]], [["install-all"]]])(
    "engine %j without a known subcommand prints usage",
    async (args) => {
      const run = await cli(["engine", ...args])
      expect(run.code).toBe(EXIT_USAGE)
      expect(run.stdout).toBe("")
      expect(run.stderr).toBe(USAGE)
    },
  )

  test.each([
    [["install", "extra"], 'Unknown option "extra".'],
    [["status", "--bogus"], 'Unknown option "--bogus".'],
    [["status", "--read-only"], 'Unknown option "--read-only".'],
    [["status", "--no-browser-sandbox"], 'Unknown option "--no-browser-sandbox".'],
    [
      ["install", "--no-browser-sandbox=yes"],
      'Unknown value "yes" in --no-browser-sandbox; use one of 1, true, 0, false.',
    ],
    [["install", "--toolsets=alpha"], 'Unknown option "--toolsets".'],
    [["install", "--state-dir"], "Option --state-dir needs a value."],
    [["status", "--state-dir="], "Option --state-dir needs a value."],
    [["status", "--state-dir", "--other"], "Option --state-dir needs a value."],
    [["status", "--state-dir", "relative"], "--state-dir must be an absolute path."],
  ])("engine %j is a usage error", async (args, message) => {
    const run = await cli(["engine", ...args])
    expect(run.code).toBe(EXIT_USAGE)
    expect(run.stdout).toBe("")
    expect(run.stderr).toBe(`${PROJECT.cli}: ${message}\n`)
  })

  test("ignores invalid variables of other settings", async () => {
    const stateDir = await tempDir()
    const run = await cli(["engine", "status", "--state-dir", stateDir], "", {
      env: { DEMO_TOOLSETS: "nonexistent", DEMO_UNATTENDED: "maybe", DEMO_GRANT_KEY: "short" },
    })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toStartWith("engine: not installed")
  })

  test("status ignores the sandbox variable, even an invalid one", async () => {
    const stateDir = await tempDir()
    const run = await cli(["engine", "status", "--state-dir", stateDir], "", {
      env: { DEMO_NO_BROWSER_SANDBOX: "maybe" },
    })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toStartWith("engine: not installed")
  })

  test("is not a tool: `list` omits it and `run` does not know it", async () => {
    const list = await cli(["list", "--toolsets", "all"])
    expect(list.code).toBe(EXIT_OK)
    expect(JSON.stringify(json(list))).not.toContain("engine")
    const run = await cli(["run", "engine", "--cwd", await tempDir()])
    expect(run.code).toBe(EXIT_FAILED)
    expect(json(run).error.message).toBe('Unknown tool "engine".')
  })

  test("the top-level usage names the engine commands", async () => {
    const unknown = await cli(["frobnicate"])
    expect(unknown.code).toBe(EXIT_USAGE)
    expect(unknown.stderr).toContain("or engine install|status.")
  })
})
