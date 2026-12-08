import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { isAbortError } from "../errors"
import { loadPages, type PagesRequest } from "./load"
import { loaderSetup, pageLoad, pagesRequest, pathExists, replyFor, toolError, type LoaderSetup } from "./load.testing"

afterEach(removeTempDirs)

const PROGRAM = "The page driver"
const TWO: PagesRequest = { loads: [pageLoad("first"), pageLoad("second")] }

/** Loads TWO against the fake driver, with a `use` that must not be reached, and says how it failed. */
async function failedLoad(setup: LoaderSetup) {
  const error = await toolError(
    loadPages(setup.ctx, TWO, () => {
      throw new Error("use was reached")
    }),
  )
  expect(await pathExists((await setup.host.request()).scratch_dir)).toBe(false)
  return error
}

describe("a driver that fails", () => {
  test("exiting non-zero is an upstream_error with the line it wrote", async () => {
    const setup = await loaderSetup()
    await setup.host.fail(1, "browser crashed")
    const error = await failedLoad(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(`${PROGRAM} failed (exit 1): browser crashed`)
    expect(error.details).toEqual({ program: PROGRAM, exit_code: 1 })
  })

  test("printing what is not JSON is an upstream_error", async () => {
    const setup = await loaderSetup()
    await setup.host.reply("<html>not json</html>")
    const error = await failedLoad(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe("The page driver's reply is not one the loader reads.")
    expect(error.details).toEqual({ program: PROGRAM })
  })

  test("printing nothing is an upstream_error", async () => {
    const setup = await loaderSetup()
    await setup.host.reply("")
    expect((await failedLoad(setup)).code).toBe("upstream_error")
  })

  test("printing a reply that fails the schema is an upstream_error", async () => {
    const setup = await loaderSetup()
    await setup.host.reply({ ...replyFor(TWO), protocol: 2 })
    const error = await failedLoad(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.details).toEqual({ program: PROGRAM })
  })

  test("printing a load the schema does not read is an upstream_error", async () => {
    const setup = await loaderSetup()
    const reply = replyFor(TWO)
    await setup.host.reply({ ...reply, loads: [reply.loads[0], { ...reply.loads[1], outcome: "exploded" }] })
    expect((await failedLoad(setup)).code).toBe("upstream_error")
  })

  test.each([
    ["other ids", replyFor({ loads: [pageLoad("first"), pageLoad("third")] })],
    ["the ids in another order", replyFor({ loads: [pageLoad("second"), pageLoad("first")] })],
    ["fewer loads", replyFor({ loads: [pageLoad("first")] })],
    ["more loads", replyFor({ loads: [pageLoad("first"), pageLoad("second"), pageLoad("third")] })],
  ])("answering %s than the request's is an upstream_error", async (_, reply) => {
    const setup = await loaderSetup()
    await setup.host.reply(reply)
    const error = await failedLoad(setup)
    expect(error.code).toBe("upstream_error")
    expect(error.details).toEqual({ program: PROGRAM })
  })

  test("outliving its limit is stopped, and the limit is the budget plus the grace", async () => {
    const setup = await loaderSetup()
    await setup.host.hang()
    const request: PagesRequest = { ...pagesRequest(), budgetMs: 1_000 }
    const error = await toolError(loadPages(setup.ctx, request, () => "used", 50))
    expect(error.code).toBe("upstream_error")
    expect(error.message).toBe(`${PROGRAM} did not finish within 2 s.`)
    expect(error.details).toEqual({ program: PROGRAM, timeout_seconds: 2 })
    expect(await pathExists((await setup.host.request()).scratch_dir)).toBe(false)
  })
})

describe("an abort", () => {
  test("propagates as the abort, and the scratch directory is still removed", async () => {
    const setup = await loaderSetup()
    await setup.host.hang()
    const controller = new AbortController()
    const loading = loadPages({ ...setup.ctx, signal: controller.signal }, pagesRequest(), () => "used").catch(
      (error: unknown) => error,
    )
    await setup.host.started()
    controller.abort()
    expect(isAbortError(await loading)).toBe(true)
    expect(await pathExists((await setup.host.request()).scratch_dir)).toBe(false)
  })

  test("before the call starts nothing", async () => {
    const setup = await loaderSetup()
    const controller = new AbortController()
    controller.abort()
    const caught = await loadPages({ ...setup.ctx, signal: controller.signal }, pagesRequest(), () => "used").catch(
      (error: unknown) => error,
    )
    expect(isAbortError(caught)).toBe(true)
    expect(await setup.host.calls()).toBe(0)
  })
})
