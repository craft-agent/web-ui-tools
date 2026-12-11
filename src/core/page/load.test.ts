import { afterEach, describe, expect, test } from "bun:test"
import { readdir, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../engine/engine.testing"
import { LIBRARY_NAME } from "../engine/pin"
import { NO_BROWSER_SANDBOX_OPTION } from "../engine/sandbox"
import { enginePaths } from "../engine/state"
import { DEFAULT_PAGE_HOSTS, PAGE_HOSTS_OPTION } from "./hosts"
import {
  CALL_BUDGET_MS,
  PAGE_READY_MS,
  engineAvailability,
  loadPages,
  type EngineUnavailable,
  type PagesRequest,
} from "./load"
import {
  FAKE_BROWSER_VERSION,
  TEST_CLI,
  editRecord,
  loaderSetup,
  pageLoad,
  pagesRequest,
  pathExists,
  removeRecord,
  replyFor,
  type LoaderSetup,
} from "./load.testing"
import { DRIVER_PROTOCOL } from "./protocol"

afterEach(removeTempDirs)

const GIVEN: PagesRequest = {
  loads: [
    {
      id: "phone",
      url: "https://localhost:3000/about",
      viewport: { width: 390, height: 844 },
      colorScheme: "dark",
      touch: true,
      reducedMotion: false,
      waitFor: "#app",
      warmUp: false,
      steps: [{ kind: "screenshot", name: "phone.png" }],
    },
    pageLoad("home"),
  ],
  pageTimeoutMs: 12_000,
  budgetMs: 90_000,
}

describe("loadPages with a ready engine", () => {
  test("starts the driver under the engine's Node and hands what it gave to use", async () => {
    const { ctx, ownDir, host } = await loaderSetup()
    await host.reply(replyFor(GIVEN))
    const pages = await loadPages(ctx, GIVEN, (loaded) => loaded)
    const { scratch_dir: scratchDir } = await host.request()
    expect(pages).toEqual({
      available: true,
      browserVersion: FAKE_BROWSER_VERSION,
      scratchDir,
      loads: replyFor(GIVEN).loads,
    })
    expect(await host.calls()).toBe(1)
    expect(await host.args()).toEqual([join(ownDir, "dist", "driver.js")])
  })

  test("writes the request with the given values and the defaults on standard input", async () => {
    const { ctx, stateDir, host } = await loaderSetup()
    await host.reply(replyFor(GIVEN))
    await loadPages(ctx, GIVEN, () => undefined)
    const sent = await host.request()
    expect(sent).toEqual({
      protocol: DRIVER_PROTOCOL,
      engine_dir: enginePaths(stateDir).dir,
      scratch_dir: sent.scratch_dir,
      hosts: [...DEFAULT_PAGE_HOSTS],
      page_timeout_ms: 12_000,
      deadline_ms: 90_000,
      sandbox: true,
      loads: [
        {
          id: "phone",
          url: "https://localhost:3000/about",
          viewport: { width: 390, height: 844 },
          color_scheme: "dark",
          reduced_motion: false,
          touch: true,
          wait_for: "#app",
          warm_up: false,
          steps: [{ kind: "screenshot", name: "phone.png" }],
        },
        {
          id: "home",
          url: "http://localhost:3000/",
          viewport: { width: 1280, height: 800 },
          color_scheme: "light",
          reduced_motion: true,
          touch: false,
          warm_up: true,
          steps: [],
        },
      ],
    })
    expect(Object.keys(sent.loads[1]!)).not.toContain("wait_for")
  })

  test("gives a page and a call the conventions' time when the request names none", async () => {
    const { ctx, host } = await loaderSetup()
    const request = pagesRequest()
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    const sent = await host.request()
    expect(sent.page_timeout_ms).toBe(PAGE_READY_MS)
    expect(sent.deadline_ms).toBe(CALL_BUDGET_MS)
    expect([PAGE_READY_MS, CALL_BUDGET_MS]).toEqual([30_000, 300_000])
  })

  test("hands the driver the rule of the page_hosts option", async () => {
    const hosts = ["staging.example.test", "10.0.0.0/8"]
    const { ctx, host } = await loaderSetup({ [PAGE_HOSTS_OPTION]: hosts })
    const request: PagesRequest = { loads: [pageLoad("staging", "http://staging.example.test/")] }
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    expect((await host.request()).hosts).toEqual(hosts)
  })

  test.each([
    [undefined, true],
    [false, true],
    [true, false],
  ])("with the no_browser_sandbox option %p asks the driver for sandbox %p", async (option, sandbox) => {
    const { ctx, host } = await loaderSetup(option === undefined ? {} : { [NO_BROWSER_SANDBOX_OPTION]: option })
    const request = pagesRequest()
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    expect((await host.request()).sandbox).toBe(sandbox)
  })

  test("runs the driver in the scratch directory with a small environment of its own", async () => {
    const { ctx, stateDir, host } = await loaderSetup()
    const request = pagesRequest()
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    const { scratch_dir } = await host.request()
    const env = await host.env()
    expect(await host.cwd()).toBe(scratch_dir)
    expect(env.PLAYWRIGHT_BROWSERS_PATH).toBe(enginePaths(stateDir).browsers)
    expect(env.TMPDIR).toBe(scratch_dir)
    expect(env.PATH).toBe("/usr/bin:/bin")
    expect(env.HOME).toBe("/home/test")
    expect(env).not.toHaveProperty("SECRET_TOKEN")
  })
})

describe("the scratch directory", () => {
  test("is private and holds the driver's files while use runs, and is gone after", async () => {
    const { ctx, host } = await loaderSetup()
    const request = pagesRequest()
    await host.reply(replyFor(request))
    let scratch = ""
    await loadPages(ctx, request, async () => {
      scratch = (await host.request()).scratch_dir
      expect((await stat(scratch)).mode & 0o777).toBe(0o700)
      expect(await readdir(scratch)).toEqual(["screenshot.png"])
    })
    expect(scratch).not.toBe("")
    expect(await pathExists(scratch)).toBe(false)
  })

  test("is gone after use throws, and the error is use's own", async () => {
    const { ctx, host } = await loaderSetup()
    const request = pagesRequest()
    await host.reply(replyFor(request))
    const mistake = new Error("use failed")
    const caught = await loadPages(ctx, request, () => {
      throw mistake
    }).catch((error: unknown) => error)
    expect(caught).toBe(mistake)
    expect(await pathExists((await host.request()).scratch_dir)).toBe(false)
  })

  test("is gone after use returns, whatever it returns", async () => {
    const { ctx, host } = await loaderSetup()
    const request = pagesRequest()
    await host.reply(replyFor(request))
    expect(await loadPages(ctx, request, async () => "kept")).toBe("kept")
    expect(await pathExists((await host.request()).scratch_dir)).toBe(false)
  })
})

/** Spoils the engine in one way each, with the status and reason `readEngineState` gives it. */
const SPOILED: [
  string,
  (setup: LoaderSetup) => Promise<void>,
  EngineUnavailable["status"],
  EngineUnavailable["reason"],
][] = [
  ["no record", removeRecord, "missing", undefined],
  ["an unreadable record", ({ stateDir }) => writeFile(enginePaths(stateDir).record, "{}"), "mismatch", "record"],
  [
    "another library",
    ({ stateDir }) =>
      writeFile(
        join(enginePaths(stateDir).library, "package.json"),
        JSON.stringify({ name: LIBRARY_NAME, version: "0.0.0" }),
      ),
    "mismatch",
    "library",
  ],
  [
    "a browser that is not whole",
    ({ stateDir }) => rm(join(enginePaths(stateDir).browser, "INSTALLATION_COMPLETE")),
    "mismatch",
    "browser",
  ],
  ["another platform", (setup) => editRecord(setup, { os: "plan9" }), "mismatch", "platform"],
  ["a Node that is not a path", (setup) => editRecord(setup, { node: "node" }), "mismatch", "node"],
]

describe("without a usable engine", () => {
  test.each(SPOILED)("%s: use gets the way to install it, and nothing is started", async (_, spoil, status, reason) => {
    const setup = await loaderSetup()
    await spoil(setup)
    const request = pagesRequest()
    await setup.host.reply(replyFor(request))
    const seen: unknown[] = []
    const result = await loadPages(setup.ctx, request, (pages) => {
      seen.push(pages)
      return "used"
    })
    const expected: EngineUnavailable = {
      available: false,
      status,
      ...(reason !== undefined && { reason }),
      command: `'${TEST_CLI}' engine install --state-dir '${setup.stateDir}'`,
    }
    expect(result).toBe("used")
    expect(seen).toStrictEqual([expected])
    expect(await setup.host.calls()).toBe(0)
    expect(await engineAvailability(setup.ctx)).toStrictEqual(expected)
  })

  test("quotes a state directory with a quote in it in the command", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    const ctx = { ...setup.ctx, stateDir: "/state/o'brien" }
    expect(await engineAvailability(ctx)).toEqual({
      available: false,
      status: "missing",
      command: `'${TEST_CLI}' engine install --state-dir '/state/o'\\''brien'`,
    })
  })

  test("engineAvailability says available for a ready engine and starts nothing", async () => {
    const setup = await loaderSetup()
    expect(await engineAvailability(setup.ctx)).toEqual({ available: true })
    expect(await setup.host.calls()).toBe(0)
  })
})
