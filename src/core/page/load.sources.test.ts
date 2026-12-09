import { afterEach, describe, expect, test } from "bun:test"
import { rm, writeFile } from "node:fs/promises"
import { removeTempDirs } from "../engine/engine.testing"
import { enginePaths } from "../engine/state"
import { checkPagesRequest, loadPages, type PagesRequest } from "./load"
import { TEST_CLI, loaderSetup, pagesRequest, removeRecord, replyFor, toolError } from "./load.testing"

afterEach(removeTempDirs)

/** A request of one load whose steps name the rules. */
function rulesRequest(): PagesRequest {
  const [load] = pagesRequest().loads
  return {
    loads: [{ ...load!, steps: [{ kind: "evaluate", script: "(arg, load) => load()", source: "rules" }] }],
    sources: ["rules"],
  }
}

describe("the sources of a request", () => {
  test("are read from the engine as UTF-8 and sent to the driver once, by name", async () => {
    const { ctx, host, stateDir } = await loaderSetup()
    const text = "window.axe = { run() {} } // 日本語 😀"
    await writeFile(enginePaths(stateDir).rulesScript, text)
    const request = { ...rulesRequest(), sources: ["rules", "rules"] as const }
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    const sent = await host.request()
    expect(sent.sources).toEqual({ rules: text })
    expect(sent.loads[0]!.steps).toEqual([...request.loads[0]!.steps!])
  })

  test.each([
    ["none", pagesRequest()],
    ["an empty list", { ...pagesRequest(), sources: [] }],
  ])("are left out of the driver's request when the request names %s", async (_, request) => {
    const { ctx, host } = await loaderSetup()
    await host.reply(replyFor(request))
    await loadPages(ctx, request, () => undefined)
    expect(await host.request()).not.toHaveProperty("sources")
  })

  test("that hold nothing fail the call as an upstream_error with the way to install the engine again, and start nothing", async () => {
    const { ctx, host, stateDir } = await loaderSetup()
    await writeFile(enginePaths(stateDir).rulesScript, "")
    const error = await toolError(loadPages(ctx, rulesRequest(), () => "used"))
    const command = `'${TEST_CLI}' engine install --state-dir '${stateDir}'`
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(`The engine's rules could not be read. Install the engine again: ${command}.`)
    expect(error.details).toEqual({ source: "rules", command })
    expect(await host.calls()).toBe(0)
  })

  test("whose file is gone are a mismatch of the engine's rules, which the loader reports before it reads anything", async () => {
    const { ctx, host, stateDir } = await loaderSetup()
    await rm(enginePaths(stateDir).rulesScript)
    const seen: unknown[] = []
    await loadPages(ctx, rulesRequest(), (pages) => seen.push(pages))
    expect(seen).toMatchObject([{ available: false, status: "mismatch", reason: "rules" }])
    expect(await host.calls()).toBe(0)
  })
})

describe("the request check for sources", () => {
  test("needs no engine: it names the sources with a text of their own and reads no file", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    await rm(enginePaths(setup.stateDir).rulesScript)
    expect(() => checkPagesRequest(setup.ctx, rulesRequest())).not.toThrow()
    const seen: unknown[] = []
    await loadPages(setup.ctx, rulesRequest(), (pages) => seen.push(pages))
    expect(seen).toMatchObject([{ available: false, status: "missing" }])
  })

  test("refuses a step that names a source in a form no source has", async () => {
    const { ctx } = await loaderSetup()
    const [load] = rulesRequest().loads
    const request: PagesRequest = { loads: [{ ...load!, steps: [{ kind: "evaluate", script: "1", source: "Rules" }] }] }
    const error = await toolError(loadPages(ctx, request, () => "used"))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("loads.0.steps.0.source")
  })
})
