import { describe, expect, test } from "bun:test"
import { stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { MAX_SCREENSHOT_HEIGHT, type DriverStep } from "../core/page/protocol"
import { runStep } from "./steps"
import { useSteps } from "./steps.testing"

const { stepsOn, scratch } = useSteps()

describe("a screenshot step", () => {
  const shot = (name: string): DriverStep => ({ kind: "screenshot", name })
  const size = (width: number, height: number) => () => ({ width, height })

  test("saves the whole page as a PNG of its own name, private, and reports the image's size", async () => {
    const { page, env } = await stepsOn({ evaluate: size(1280, 2_000), image: { width: 1280, height: 2_000 } })
    const path = join(scratch(), "home.png")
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
    await writeFile(join(scratch(), "earlier.png"), "")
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
