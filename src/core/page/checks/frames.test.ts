import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../../engine/engine.testing"
import {
  DESKTOP,
  HOME_URL,
  checkArgs,
  checkStepResults,
  checked,
  framesResult,
  loadReply,
  stepError,
} from "../check.testing"
import { PAGE_CHECKS } from "../schemas"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const

describe("the frames on a load", () => {
  test("no frames means nothing in not_run", async () => {
    const result = await checked([loadReply(1)])
    expect(result.not_run).toEqual([])
  })

  test.each([
    [framesResult(1), "1 frame"],
    [framesResult(3), "3 frames"],
    [framesResult(-1), "The frames could not be counted."],
    [stepError("bad count"), "The frames could not be counted."],
  ])("reads the frame count, or says it could not read it (%j)", async (frames, detail) => {
    const result = await checked([loadReply(1, { steps: checkStepResults({ frames }) })])
    expect(result.not_run).toEqual([{ reason: "frames_not_checked", ...LOAD, detail }])
    expect(result.checks).toEqual([...PAGE_CHECKS])
  })

  test("orders not_run by load, with the whole-load entries before those of checks", async () => {
    const args = checkArgs({
      pages: [
        { name: "away", url: `${HOME_URL}away` },
        { name: LOAD.page, url: HOME_URL },
      ],
    })
    const result = await checked(
      [
        loadReply(1, { outcome: "load_failed", detail: "not ready" }),
        loadReply(2, {
          steps: checkStepResults({
            frames: framesResult(1),
            overflow: stepError("overflow stopped"),
            images: stepError("images stopped"),
            accessibility: stepError("rules stopped"),
          }),
        }),
      ],
      args,
    )
    expect(result.not_run).toEqual([
      { ...LOAD, page: "away", reason: "load_failed", detail: "not ready" },
      { ...LOAD, reason: "frames_not_checked", detail: "1 frame" },
      { ...LOAD, check: "overflow", reason: "check_failed", detail: "overflow stopped" },
      { ...LOAD, check: "accessibility", reason: "check_failed", detail: "rules stopped" },
      { ...LOAD, check: "images", reason: "check_failed", detail: "images stopped" },
    ])
  })

  test("if no step gave a result, the frames entry still comes first", async () => {
    const result = await checked([loadReply(1, { steps: [] })])
    expect(result.not_run).toEqual([
      { ...LOAD, reason: "frames_not_checked", detail: "The frames could not be counted." },
      { ...LOAD, check: "overflow", reason: "check_failed", detail: "The step did not run." },
      { ...LOAD, check: "accessibility", reason: "check_failed", detail: "The step did not run." },
      { ...LOAD, check: "focus", reason: "check_failed", detail: "The step did not run." },
      { ...LOAD, check: "images", reason: "check_failed", detail: "The step did not run." },
    ])
  })
})
