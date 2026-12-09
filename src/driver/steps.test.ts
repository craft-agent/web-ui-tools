import { describe, expect, test } from "bun:test"
import type { JsonValue } from "../core/errors"
import { MAX_VALUE_BYTES, type DriverStep } from "../core/page/protocol"
import { fakeClock, fakeLibrary, loadEnv } from "./library.testing"
import { runLoad } from "./load"
import { PAGE_URL as URL, driverLoad } from "./request.testing"
import { runStep } from "./steps"
import { evaluate, useSteps } from "./steps.testing"

const { stepsOn } = useSteps()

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
