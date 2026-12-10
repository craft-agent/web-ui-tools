import { describe, expect, test } from "bun:test"
import type { JsonValue } from "../core/errors"
import type { DriverStep } from "../core/page/protocol"
import { fakeLibrary, loadEnv } from "./library.testing"
import { runLoad } from "./load"
import { PAGE_URL as URL, driverLoad } from "./request.testing"
import { runStep } from "./steps"
import { evaluate, useSteps } from "./steps.testing"

const { stepsOn } = useSteps()

describe("an evaluate step that names a source", () => {
  const withSource = (name: string, arg?: JsonValue): DriverStep => ({
    kind: "evaluate",
    script: "(arg, load) => load()",
    arg,
    source: name,
  })

  test("gives the script a function that runs the source with no module loader in sight", async () => {
    const { page, env } = await stepsOn({ evaluate: () => 7 }, undefined, { rules: "window.rules = 1" })
    expect(await runStep(env, withSource("rules", { a: 1 }))).toEqual({ ok: true, kind: "evaluate", value: 7 })
    expect(page.evaluated).toEqual([
      `((arg, load) => load())({"a":1}, () => { ((define, module, exports) => {
window.rules = 1
})() })`,
    ])
  })

  test("passes null for a step with no argument, and holds the source to its own line", async () => {
    const { page, env } = await stepsOn({}, undefined, { rules: "// ends in a comment" })
    await runStep(env, withSource("rules"))
    expect(page.evaluated).toEqual([
      `((arg, load) => load())(null, () => { ((define, module, exports) => {
// ends in a comment
})() })`,
    ])
  })

  test("runs a step that names none as before, whatever the request holds", async () => {
    const { page, env } = await stepsOn({ evaluate: () => 1 }, undefined, { rules: "window.rules = 1" })
    await runStep(env, evaluate("() => 1", 2))
    expect(page.evaluated).toEqual(["(() => 1)(2)"])
  })

  test.each(["rules", "constructor", "toString"])(
    "fails as a step when the request holds no source named %s",
    async (name) => {
      const { page, env } = await stepsOn({ evaluate: () => 1 })
      expect(await runStep(env, withSource(name))).toEqual({
        ok: false,
        kind: "evaluate",
        error: `The request holds no source named ${name}.`,
      })
      expect(page.evaluated).toEqual([])
    },
  )

  test("fails with the page's error like any other evaluate step", async () => {
    const { env } = await stepsOn(
      {
        evaluate: () => {
          throw new Error("The rules did not load.")
        },
      },
      undefined,
      { rules: "" },
    )
    expect(await runStep(env, withSource("rules"))).toEqual({
      ok: false,
      kind: "evaluate",
      error: "The rules did not load.",
    })
  })

  test("reaches the page through a load that carries the request's sources", async () => {
    const fakes = fakeLibrary({ scripts: { [URL]: { evaluate: () => "done" } } })
    const steps: DriverStep[] = [withSource("rules"), withSource("other")]
    const reply = await runLoad(
      loadEnv(fakes, { sources: { rules: "window.rules = 1" } }),
      driverLoad({ url: URL, steps }),
    )
    expect(reply.steps).toEqual([
      { ok: true, kind: "evaluate", value: "done" },
      { ok: false, kind: "evaluate", error: "The request holds no source named other." },
    ])
    expect(fakes.browser.contexts[0]!.pages[0]!.evaluated.at(-1)).toContain("window.rules = 1")
  })
})
