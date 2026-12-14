import { describe, expect, test } from "bun:test"
import { checkPages } from "./measure-act-check.mjs"

const pagesOf = (count) => Array.from({ length: count }, (_, at) => ({ name: `t${at}`, url: `http://localhost/${at}` }))
const ok = (extra = {}) => ({ status: 0, result: { findings: [], not_run: [], ...extra } })

describe("checkPages", () => {
  test("calls in batches of ten", async () => {
    const sizes = []
    const entries = await checkPages(pagesOf(25), async (batch) => {
      sizes.push(batch.length)
      return ok()
    })
    expect(sizes.sort((one, other) => other - one)).toEqual([10, 10, 5])
    expect(entries.size).toBe(25)
    expect(entries.get("t24")).toEqual({ result: { findings: [], not_run: [] } })
  })

  test("does a call that failed as a whole again page by page", async () => {
    const calls = []
    const call = async (batch) => {
      calls.push(batch.map((page) => page.name))
      if (batch.length > 1) return { status: 1, error: { code: "boom", message: "first\nsecond" } }
      return batch[0].name === "t1" ? { status: 1, error: { code: "bad_page", message: "no\nmore" } } : ok()
    }
    const entries = await checkPages(pagesOf(3), call)
    expect(calls).toEqual([["t0", "t1", "t2"], ["t0"], ["t1"], ["t2"]])
    expect(entries.get("t0").result).toBeDefined()
    expect(entries.get("t1")).toEqual({ failed: "bad_page: no" })
  })

  test("does a cut result again page by page and marks one that is still cut", async () => {
    const call = async (batch) => (batch.length > 1 || batch[0].name === "t1" ? ok({ cut: { findings: 1 } }) : ok())
    const entries = await checkPages(pagesOf(2), call)
    expect(entries.get("t0").cut).toBeUndefined()
    expect(entries.get("t1").cut).toBe(true)
  })

  test("throws, not run, when the engine is not there", async () => {
    const entry = { reason: "engine_missing", action: "web-ui-tools-cli engine install" }
    const error = await checkPages(pagesOf(2), async () => ok({ not_run: [entry] })).catch((one) => one)
    expect(error.notRun).toBe(true)
    expect(error.message).toBe("engine_missing; run: web-ui-tools-cli engine install")
  })

  test("never runs more calls at once than jobs", async () => {
    let running = 0
    let most = 0
    const call = async () => {
      running += 1
      most = Math.max(most, running)
      await new Promise((done) => setTimeout(done, 5))
      running -= 1
      return ok()
    }
    await checkPages(pagesOf(12), call, { size: 2, jobs: 3 })
    expect(most).toBe(3)
  })

  test("tells how many pages are done", async () => {
    const told = []
    await checkPages(pagesOf(3), async () => ok(), { size: 2, jobs: 1, onBatch: (done, all) => told.push([done, all]) })
    expect(told).toEqual([
      [2, 3],
      [3, 3],
    ])
  })
})
