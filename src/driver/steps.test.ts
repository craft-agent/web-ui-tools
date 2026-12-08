import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { JsonValue } from "../core/errors"
import { MAX_SCREENSHOT_HEIGHT, MAX_VALUE_BYTES, type DriverStep } from "../core/page/protocol"
import { fakeClock, fakeLibrary, loadEnv, type FakePage, type PageScript } from "./library.testing"
import { runLoad } from "./load"
import { PAGE_URL as URL, driverLoad } from "./request.testing"
import { runStep, type StepEnv } from "./steps"

let scratch: string

beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "driver-steps-"))
})

afterEach(() => rm(scratch, { recursive: true, force: true }))

/** A page the script is told to, and the environment of steps on it. */
async function stepsOn(script: PageScript, remaining = () => 60_000): Promise<{ page: FakePage; env: StepEnv }> {
  const fakes = fakeLibrary({ scripts: { [URL]: script } })
  const context = await fakes.browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "no-preference",
    hasTouch: false,
    isMobile: false,
    acceptDownloads: false,
  })
  const page = (await context.newPage()) as FakePage
  await page.goto(URL, { waitUntil: "load", timeout: 1 })
  return { page, env: { page, scratchDir: scratch, remaining } }
}

const evaluate = (script: string, arg?: JsonValue): DriverStep => ({ kind: "evaluate", script, arg })

describe("an evaluate step", () => {
  test("calls the script on the argument, given as JSON", async () => {
    const { page, env } = await stepsOn({ evaluate: () => 3 })
    const result = await runStep(env, evaluate("(arg) => arg.a.length", { a: [1, "two", null] }))
    expect(result).toEqual({ ok: true, kind: "evaluate", value: 3 })
    expect(page.evaluated).toEqual(['((arg) => arg.a.length)({"a":[1,"two",null]})'])
  })

  test.each<[JsonValue | undefined, string]>([
    [undefined, "null"],
    [false, "false"],
    [0, "0"],
    [null, "null"],
  ])("passes %p as %s", async (arg, json) => {
    const { page, env } = await stepsOn({})
    await runStep(env, evaluate("() => 1", arg))
    expect(page.evaluated).toEqual([`(() => 1)(${json})`])
  })

  test("gives null for a script that returns nothing", async () => {
    const { env } = await stepsOn({ evaluate: () => undefined })
    expect(await runStep(env, evaluate("() => {}"))).toEqual({ ok: true, kind: "evaluate", value: null })
  })

  test("keeps a value up to the byte limit, as JSON, and fails one over it", async () => {
    const fits = await stepsOn({ evaluate: () => "x".repeat(MAX_VALUE_BYTES - 2) })
    expect(await runStep(fits.env, evaluate("() => 1"))).toMatchObject({ ok: true })
    const over = await stepsOn({ evaluate: () => "x".repeat(MAX_VALUE_BYTES - 1) })
    expect(await runStep(over.env, evaluate("() => 1"))).toEqual({
      ok: false,
      kind: "evaluate",
      error: "The value is too large.",
    })
  })

  test("counts the bytes of the text, not its characters", async () => {
    const { env } = await stepsOn({ evaluate: () => "あ".repeat(Math.floor(MAX_VALUE_BYTES / 3)) })
    expect(await runStep(env, evaluate("() => 1"))).toMatchObject({ ok: false, error: "The value is too large." })
  })

  test("fails with the first line of the page's error", async () => {
    const { env } = await stepsOn({
      evaluate: () => {
        throw new Error("Evaluation failed: ReferenceError: x is not defined\n    at <anonymous>:1:1")
      },
    })
    expect(await runStep(env, evaluate("() => x"))).toEqual({
      ok: false,
      kind: "evaluate",
      error: "Evaluation failed: ReferenceError: x is not defined",
    })
  })

  test("fails when it is not done within the run's time, as the run's time was up", async () => {
    const { env } = await stepsOn({ evaluate: () => new Promise(() => {}) }, () => 20)
    expect(await runStep(env, evaluate("() => 1"))).toEqual({
      ok: false,
      kind: "evaluate",
      error: "The run's time was up.",
    })
  })
})

describe("a tab step", () => {
  const tab = (max: number): DriverStep => ({ kind: "tab", max, script: "() => document.activeElement.tagName" })

  test("presses Tab, reads the focus after each press, and stops after the value that says done", async () => {
    const { page, env } = await stepsOn({
      evaluate: (_expression, call) => (call < 2 ? { tag: "A", done: false } : { tag: "BODY", done: true }),
    })
    const result = await runStep(env, tab(10))
    expect(result).toEqual({
      ok: true,
      kind: "tab",
      values: [
        { tag: "A", done: false },
        { tag: "A", done: false },
        { tag: "BODY", done: true },
      ],
      presses: 3,
    })
    expect(page.keys).toEqual(["Tab", "Tab", "Tab"])
    expect(page.evaluated).toEqual(Array(3).fill("(() => document.activeElement.tagName)()"))
  })

  test("stops at its maximum", async () => {
    const { page, env } = await stepsOn({ evaluate: () => "A" })
    expect(await runStep(env, tab(4))).toEqual({ ok: true, kind: "tab", values: ["A", "A", "A", "A"], presses: 4 })
    expect(page.keys).toEqual(["Tab", "Tab", "Tab", "Tab"])
  })

  test("does not stop for a value that only looks done", async () => {
    const { env } = await stepsOn({ evaluate: () => ({ done: "true" }) })
    expect(await runStep(env, tab(2))).toMatchObject({ ok: true, presses: 2 })
  })

  test("fails when the values of all its presses together are too large", async () => {
    const { env } = await stepsOn({ evaluate: () => "x".repeat(MAX_VALUE_BYTES / 4) })
    expect(await runStep(env, tab(10))).toEqual({ ok: false, kind: "tab", error: "The value is too large." })
  })
})

describe("a screenshot step", () => {
  const shot = (name: string): DriverStep => ({ kind: "screenshot", name })
  const size = (width: number, height: number) => () => ({ width, height })

  test("saves the whole page as a PNG of its own name, private, and reports the image's size", async () => {
    const { page, env } = await stepsOn({ evaluate: size(1280, 2_000), image: { width: 1280, height: 2_000 } })
    const path = join(scratch, "home.png")
    expect(await runStep(env, shot("home"))).toEqual({
      ok: true,
      kind: "screenshot",
      path,
      width: 1280,
      height: 2_000,
      cut: false,
    })
    expect(page.screenshots).toEqual([{ path, fullPage: true, animations: "disabled", caret: "hide" }])
    expect((await stat(path)).mode & 0o777).toBe(0o600)
  })

  test("reports the size the file has, not the size the page said", async () => {
    const { env } = await stepsOn({ evaluate: size(1280, 2_000), image: { width: 2_560, height: 4_000 } })
    expect(await runStep(env, shot("dense"))).toMatchObject({ width: 2_560, height: 4_000 })
  })

  test("cuts a page taller than the limit there, and says so", async () => {
    const { page, env } = await stepsOn({
      evaluate: size(1_000, MAX_SCREENSHOT_HEIGHT + 1),
      image: { width: 1_000, height: MAX_SCREENSHOT_HEIGHT },
    })
    expect(await runStep(env, shot("tall"))).toMatchObject({ ok: true, height: MAX_SCREENSHOT_HEIGHT, cut: true })
    expect(page.screenshots[0].clip).toEqual({ x: 0, y: 0, width: 1_000, height: MAX_SCREENSHOT_HEIGHT })
  })

  test("takes a page of exactly the limit whole", async () => {
    const { page, env } = await stepsOn({ evaluate: size(1_000, MAX_SCREENSHOT_HEIGHT) })
    expect(await runStep(env, shot("exact"))).toMatchObject({ ok: true, cut: false })
    expect(page.screenshots[0]).not.toHaveProperty("clip")
  })

  test("fails for a name that is already used, and takes nothing", async () => {
    const { page, env } = await stepsOn({ evaluate: size(100, 100) })
    expect(await runStep(env, shot("again"))).toMatchObject({ ok: true })
    expect(await runStep(env, shot("again"))).toEqual({
      ok: false,
      kind: "screenshot",
      error: "A screenshot named again was already taken.",
    })
    await writeFile(join(scratch, "earlier.png"), "")
    expect(await runStep(env, shot("earlier"))).toMatchObject({ ok: false })
    expect(page.screenshots).toHaveLength(1)
  })

  test("fails when the page's size cannot be read", async () => {
    const { env } = await stepsOn({ evaluate: () => "nothing" })
    expect(await runStep(env, shot("blind"))).toEqual({
      ok: false,
      kind: "screenshot",
      error: "The page's size could not be read.",
    })
  })
})

describe("the steps of a load", () => {
  test("run in order, and a step that fails does not stop the next", async () => {
    const fakes = fakeLibrary({
      scripts: {
        [URL]: {
          evaluate: (_expression, call) => {
            if (call === 0) throw new Error("boom")
            return call
          },
        },
      },
    })
    const steps: DriverStep[] = [evaluate("() => 0"), evaluate("() => 1"), evaluate("() => 2")]
    const reply = await runLoad(loadEnv(fakes), driverLoad({ url: URL, steps }))
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([
      { ok: false, kind: "evaluate", error: "boom" },
      { ok: true, kind: "evaluate", value: 1 },
      { ok: true, kind: "evaluate", value: 2 },
    ])
  })

  test("that come after the run's time is up fail as such, each with its own kind", async () => {
    const clock = fakeClock()
    const fakes = fakeLibrary({
      scripts: {
        [URL]: {
          evaluate: () => {
            clock.advance(10_000)
            return 1
          },
        },
      },
    })
    const steps: DriverStep[] = [
      evaluate("() => 1"),
      { kind: "tab", max: 3, script: "() => 1" },
      { kind: "screenshot", name: "late" },
    ]
    const reply = await runLoad(loadEnv(fakes, { now: clock.now, deadline: 5_000 }), driverLoad({ url: URL, steps }))
    expect(reply.outcome).toBe("loaded")
    expect(reply.steps).toEqual([
      { ok: true, kind: "evaluate", value: 1 },
      { ok: false, kind: "tab", error: "The run's time was up." },
      { ok: false, kind: "screenshot", error: "The run's time was up." },
    ])
  })
})
