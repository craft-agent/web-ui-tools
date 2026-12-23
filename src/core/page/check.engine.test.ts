import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { invoke } from "../tool"
import { DESKTOP, checkArgs } from "./check.testing"
import { TEST_CLI, editRecord, loaderSetup, removeRecord } from "./load.testing"
import { pageRead } from "./read"
import { PAGE_CHECKS, PAGE_REPORT_NOTE, type NotRun } from "./schemas"

afterEach(removeTempDirs)

function everyCheckNotRun(setup: { stateDir: string }, reason: NotRun["reason"], detail?: string): NotRun[] {
  return PAGE_CHECKS.map((check) => ({
    check,
    reason,
    ...(detail !== undefined && { detail }),
    action: `'${TEST_CLI}' engine install --state-dir '${setup.stateDir}'`,
  }))
}

describe("without a usable engine", () => {
  test("lists every check as not run with the install command, and starts nothing", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    const result = await invoke(pageRead, checkArgs(), setup.ctx)
    expect(result).toEqual({
      report_version: 1,
      viewports: [DESKTOP],
      color_schemes: ["light"],
      checks: [],
      not_run: everyCheckNotRun(setup, "engine_missing"),
      redirected: [],
      findings: [],
      blocked: [],
      counts: {},
      note: PAGE_REPORT_NOTE,
    })
    expect(await setup.host.calls()).toBe(0)
  })

  test("says which part of a mismatching engine differs", async () => {
    const setup = await loaderSetup()
    await editRecord(setup, { os: "plan9" })
    const result = await invoke(pageRead, checkArgs(), setup.ctx)
    expect(result.not_run).toEqual(everyCheckNotRun(setup, "engine_mismatch", "platform"))
    expect(result.checks).toEqual([])
    expect(await setup.host.calls()).toBe(0)
  })

  test("still says what the call was held to, from the settings when it names none", async () => {
    const setup = await loaderSetup({ viewports: ["800x600"], color_schemes: ["dark", "light"] })
    await removeRecord(setup)
    const result = await invoke(pageRead, checkArgs({ viewports: undefined, color_schemes: undefined }), setup.ctx)
    expect(result.viewports).toEqual(["800x600"])
    expect(result.color_schemes).toEqual(["dark", "light"])
  })

  test("is still refused for a host outside the rule", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    const args = checkArgs({ pages: [{ name: "away", url: "http://example.com/" }] })
    await expect(invoke(pageRead, args, setup.ctx)).rejects.toMatchObject({ code: "forbidden" })
  })
})
