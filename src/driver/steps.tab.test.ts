import { describe, expect, test } from "bun:test"
import { MAX_VALUE_BYTES, type DriverStep } from "../core/page/protocol"
import { runStep } from "./steps"
import { useSteps } from "./steps.testing"

const { stepsOn } = useSteps()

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
