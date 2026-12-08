import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs } from "../engine/engine.testing"
import type { ErrorCode } from "../errors"
import { checkPagesRequest, engineAvailability, loadPages, type PagesRequest } from "./load"
import { loaderSetup, pageLoad, pagesRequest, removeRecord, replyFor, toolError } from "./load.testing"
import { MAX_LOADS, MAX_STEPS } from "./protocol"

afterEach(removeTempDirs)

const OUTSIDE = "http://example.com/"

function withLoad(patch: Partial<ReturnType<typeof pageLoad>>, id = "page-0"): PagesRequest {
  return { loads: [{ ...pageLoad(id), ...patch }] }
}

const REFUSED: [string, PagesRequest, ErrorCode, string][] = [
  ["no loads", { loads: [] }, "invalid_argument", "at least one"],
  ["more loads than a call makes", pagesRequest(MAX_LOADS + 1), "invalid_argument", `at most ${MAX_LOADS}`],
  ["a URL that is none", withLoad({ url: "not a url" }), "invalid_argument", "is not a URL"],
  ["a file URL", withLoad({ url: "file:///etc/hosts" }), "invalid_argument", "not file"],
  ["a URL with credentials", withLoad({ url: "http://me:secret@localhost/" }), "invalid_argument", "user name"],
  ["a host outside the rule", withLoad({ url: OUTSIDE }), "forbidden", "example.com"],
  [
    "a host outside the rule in the third load only",
    { loads: [pageLoad("a"), pageLoad("b"), pageLoad("c", OUTSIDE)] },
    "forbidden",
    "example.com",
  ],
  ["ids that repeat", { loads: [pageLoad("same"), pageLoad("same")] }, "invalid_argument", "unique"],
  ["an id of 121 characters", withLoad({}, "x".repeat(121)), "invalid_argument", "loads.0.id"],
  [
    "a viewport of 100 pixels",
    withLoad({ viewport: { width: 100, height: 800 } }),
    "invalid_argument",
    "loads.0.viewport.width",
  ],
  [
    `more than ${MAX_STEPS} steps`,
    withLoad({ steps: Array.from({ length: MAX_STEPS + 1 }, () => ({ kind: "evaluate" as const, script: "1" })) }),
    "invalid_argument",
    "loads.0.steps",
  ],
  ["a page time of 5 ms", { ...pagesRequest(), pageTimeoutMs: 5 }, "invalid_argument", "page_timeout_ms"],
  ["a budget of 5 ms", { ...pagesRequest(), budgetMs: 5 }, "invalid_argument", "deadline_ms"],
]

describe("a request the loader refuses", () => {
  test.each(REFUSED)("%s: refused before anything runs", async (_, request, code, mention) => {
    const { ctx, host } = await loaderSetup()
    await host.reply(replyFor(pagesRequest()))
    const error = await toolError(loadPages(ctx, request, () => "used"))
    expect(error.code).toBe(code)
    expect(error.message).toContain(mention)
    expect(await host.calls()).toBe(0)
    expect(() => checkPagesRequest(ctx, request)).toThrow(error.message)
  })

  test("names the limit of loads in the details", async () => {
    const { ctx } = await loaderSetup()
    const error = await toolError(loadPages(ctx, pagesRequest(MAX_LOADS + 1), () => undefined))
    expect(error.details).toEqual({ max: MAX_LOADS })
  })

  test("names the reason and the host of a host outside the rule", async () => {
    const { ctx } = await loaderSetup()
    const error = await toolError(loadPages(ctx, withLoad({ url: OUTSIDE }), () => undefined))
    expect(error.details).toEqual({ reason: "host_not_allowed", host: "example.com" })
  })

  test("is refused before the engine is read, so a missing engine does not hide it", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    const error = await toolError(loadPages(setup.ctx, withLoad({ url: OUTSIDE }), () => "used"))
    expect(error.code).toBe("forbidden")
  })

  test("is accepted by checkPagesRequest when it is one the loader carries out", async () => {
    const { ctx } = await loaderSetup()
    expect(() => checkPagesRequest(ctx, pagesRequest(MAX_LOADS))).not.toThrow()
  })
})

describe("what the entry point did not supply", () => {
  test.each(["stateDir", "ownDir", "runtime"] as const)("no %s is an internal_error", async (name) => {
    const { ctx, host } = await loaderSetup()
    const error = await toolError(loadPages({ ...ctx, [name]: undefined }, pagesRequest(), () => "used"))
    expect(error.code).toBe("internal_error")
    expect(error.message).toContain(name)
    expect(await host.calls()).toBe(0)
  })

  test.each(["stateDir", "runtime"] as const)("engineAvailability without %s is an internal_error", async (name) => {
    const { ctx } = await loaderSetup()
    const error = await toolError(engineAvailability({ ...ctx, [name]: undefined }))
    expect(error.code).toBe("internal_error")
    expect(error.message).toContain(name)
  })

  test("a driver missing from the package is an internal_error, and nothing is started", async () => {
    const { ctx, ownDir, host } = await loaderSetup()
    await rm(join(ownDir, "dist", "driver.js"))
    const error = await toolError(loadPages(ctx, pagesRequest(), () => "used"))
    expect(error.code).toBe("internal_error")
    expect(error.message).toContain("page driver is missing")
    expect(await host.calls()).toBe(0)
  })

  test("a directory where the driver should be is as good as none", async () => {
    const { ctx, ownDir } = await loaderSetup()
    await rm(join(ownDir, "dist", "driver.js"))
    await mkdir(join(ownDir, "dist", "driver.js"))
    expect((await toolError(loadPages(ctx, pagesRequest(), () => "used"))).code).toBe("internal_error")
  })

  test("a missing driver does not matter while there is no engine to run it", async () => {
    const setup = await loaderSetup()
    await removeRecord(setup)
    await rm(join(setup.ownDir, "dist", "driver.js"))
    const result = await loadPages(setup.ctx, pagesRequest(), (pages) => pages)
    expect(result).toMatchObject({ available: false, status: "missing" })
  })
})
