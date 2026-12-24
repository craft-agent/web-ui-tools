import { afterEach, describe, expect, test } from "bun:test"
import { BROWSER_VERSION, LIBRARY_NAME, LIBRARY_VERSION, RULES_NAME, RULES_VERSION, enginePaths } from "../core"
import { removeTempDirs, tempDir, type FakeEngine } from "../core/engine/engine.testing"
import { PROJECT } from "../project"
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE } from "./cli"
import { STATE_DIR_FLAG } from "./command-args"
import { installSurroundings } from "./engine.testing"
import { cli } from "./testing"

afterEach(removeTempDirs)

async function install(overrides: Parameters<typeof cli>[2] = {}, args: (stateDir: string) => string[] = flagArgs) {
  const { fake, stateDir, io } = await installSurroundings()
  const run = await cli(["engine", "install", ...args(stateDir)], "", { ...io, ...overrides })
  return { run, fake, stateDir }
}

const flagArgs = (stateDir: string) => [STATE_DIR_FLAG, stateDir]

/** The word the browser's start was given, `sandbox` or `no-sandbox`: the last argument of the second Node call. */
async function startWord(fake: FakeEngine): Promise<string | undefined> {
  return (await fake.nodeCalls())[1]?.args.at(-1)
}

describe("engine install", () => {
  test("prints progress on stderr and the ready result on stdout", async () => {
    const { run, fake, stateDir } = await install()
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toBe(
      `The engine is ready: ${LIBRARY_NAME} ${LIBRARY_VERSION} with Chromium headless shell ${BROWSER_VERSION} and ${RULES_NAME} ${RULES_VERSION} in ${enginePaths(stateDir).dir}.\n`,
    )
    expect(run.stderr).toBe(
      `Installing ${LIBRARY_NAME} ${LIBRARY_VERSION} and ${RULES_NAME} ${RULES_VERSION} from the pinned lockfile…\nInstalling Chromium headless shell ${BROWSER_VERSION}…\nStarting the browser once…\n`,
    )
    expect((await fake.npmCalls()).map((call) => call.args[0])).toEqual(["--version", "ci"])
    expect(await fake.nodeCalls()).toHaveLength(2)
  })

  test("takes the equals form of the state flag", async () => {
    const { run, stateDir } = await install({}, (dir) => [`${STATE_DIR_FLAG}=${dir}`])
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toContain(enginePaths(stateDir).dir)
  })

  test("uses the environment's state directory without a flag", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    const run = await cli(["engine", "install"], "", { ...io, env: { ...fake.env, DEMO_STATE_DIR: stateDir } })
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toContain(enginePaths(stateDir).dir)
  })

  test("the flag wins over the environment's state directory", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    const other = await tempDir()
    const run = await cli(["engine", "install", STATE_DIR_FLAG, stateDir], "", {
      ...io,
      env: { ...fake.env, DEMO_STATE_DIR: other },
    })
    expect(run.code).toBe(EXIT_OK)
    expect(run.stdout).toContain(enginePaths(stateDir).dir)
  })

  test("starts the browser in its sandbox unless told otherwise", async () => {
    const { run, fake } = await install()
    expect(run.code).toBe(EXIT_OK)
    expect(await startWord(fake)).toBe("sandbox")
  })

  test("the flag starts the browser without its sandbox", async () => {
    const { run, fake } = await install({}, (dir) => [STATE_DIR_FLAG, dir, "--no-browser-sandbox"])
    expect(run.code).toBe(EXIT_OK)
    expect(await startWord(fake)).toBe("no-sandbox")
  })

  test("the variable starts the browser without its sandbox, and a blank one does not", async () => {
    const off = await installSurroundings()
    const first = await cli(["engine", "install", STATE_DIR_FLAG, off.stateDir], "", {
      ...off.io,
      env: { ...off.fake.env, DEMO_NO_BROWSER_SANDBOX: "true" },
    })
    expect(first.code).toBe(EXIT_OK)
    expect(await startWord(off.fake)).toBe("no-sandbox")

    const blank = await installSurroundings()
    const second = await cli(["engine", "install", STATE_DIR_FLAG, blank.stateDir], "", {
      ...blank.io,
      env: { ...blank.fake.env, DEMO_NO_BROWSER_SANDBOX: " " },
    })
    expect(second.code).toBe(EXIT_OK)
    expect(await startWord(blank.fake)).toBe("sandbox")
  })

  test("the flag wins over a variable that says false", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    const run = await cli(["engine", "install", STATE_DIR_FLAG, stateDir, "--no-browser-sandbox"], "", {
      ...io,
      env: { ...fake.env, DEMO_NO_BROWSER_SANDBOX: "false" },
    })
    expect(run.code).toBe(EXIT_OK)
    expect(await startWord(fake)).toBe("no-sandbox")
  })

  test("--no-browser-sandbox=false keeps the sandbox a variable takes away", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    const run = await cli(["engine", "install", STATE_DIR_FLAG, stateDir, "--no-browser-sandbox=false"], "", {
      ...io,
      env: { ...fake.env, DEMO_NO_BROWSER_SANDBOX: "true" },
    })
    expect(run.code).toBe(EXIT_OK)
    expect(await startWord(fake)).toBe("sandbox")
  })

  test("an unreadable variable is a usage error", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    const run = await cli(["engine", "install", STATE_DIR_FLAG, stateDir], "", {
      ...io,
      env: { ...fake.env, DEMO_NO_BROWSER_SANDBOX: "maybe" },
    })
    expect(run.code).toBe(EXIT_USAGE)
    expect(run.stderr).toStartWith(`${PROJECT.cli}: Unknown value "maybe" in DEMO_NO_BROWSER_SANDBOX;`)
    expect(await fake.nodeCalls()).toEqual([])
  })

  test("without a Node executable it fails and runs nothing", async () => {
    const { run, fake } = await install({ node: undefined })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe("")
    expect(run.stderr).toBe(
      `${PROJECT.cli}: engine install must run under Node.js, which the engine's driver also runs under. Run this command line with node.\n`,
    )
    expect(await fake.npmCalls()).toEqual([])
    expect(await fake.nodeCalls()).toEqual([])
  })

  test("reports a failure of the core as one prefixed line", async () => {
    const { fake, stateDir, io } = await installSurroundings()
    await fake.set("fail-ci", "npm error network is down\n")
    const run = await cli(["engine", "install", STATE_DIR_FLAG, stateDir], "", io)
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stdout).toBe("")
    expect(run.stderr.split("\n").at(-2)).toBe(`${PROJECT.cli}: npm failed (exit 1): npm error network is down`)
  })

  test("reports cancellation", async () => {
    const controller = new AbortController()
    controller.abort()
    const { run } = await install({ signal: controller.signal })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stderr).toBe(`${PROJECT.cli}: Cancelled.\n`)
    expect(run.stdout).toBe("")
  })

  test("reports an unknown install directory", async () => {
    const { run } = await install({ ownDir: undefined })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stderr).toBe(`${PROJECT.cli}: The directory the tools are installed in is not known.\n`)
  })

  test("reports a package without the pin", async () => {
    const { run } = await install({ ownDir: await tempDir() })
    expect(run.code).toBe(EXIT_FAILED)
    expect(run.stderr).toStartWith(`${PROJECT.cli}: The engine's pinned file is missing from the package: `)
  })
})
