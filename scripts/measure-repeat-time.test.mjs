import { describe, expect, test } from "bun:test"
import { SHAPES, loadsOf, runTiming, timingPlan } from "./measure-repeat-time.mjs"

const pagesOf = (kind, count) =>
  Array.from({ length: count }, (_, at) => ({
    kind,
    page: `/${kind}/${at}`,
    name: `${kind}${at}`,
    url: `http://localhost/${at}`,
  }))

describe("timingPlan", () => {
  test("the calls of every shape over the first ten pages of a kind: 10 of 1 load, 10 of 2, 2 of 10, 1 of 20, 1 of 24", () => {
    const plan = timingPlan(pagesOf("focus", 40))
    const calls = (loads) => plan.filter((call) => call.loads === loads)
    expect(SHAPES.map(loadsOf)).toEqual([1, 2, 10, 20, 24])
    expect([1, 2, 10, 20, 24].map((loads) => calls(loads).length)).toEqual([10, 10, 2, 1, 1])
    expect(plan.every((call) => call.kind === "focus")).toBe(true)
  })

  test("a call of 1 load is one page at 1440x900, a call of 24 loads six pages at both viewports in both schemes", () => {
    const plan = timingPlan(pagesOf("focus", 40))
    const one = plan.find((call) => call.loads === 1)
    expect([one.pages, one.paths, one.viewports, one.schemes]).toEqual([
      [{ name: "focus0", url: "http://localhost/0" }],
      ["/focus/0"],
      ["1440x900"],
      ["light"],
    ])
    const big = plan.find((call) => call.loads === 24)
    expect([big.pages.length, big.viewports, big.schemes]).toEqual([
      6,
      ["1440x900", "375x812-touch"],
      ["light", "dark"],
    ])
  })

  test("calls of one shape use different pages, and only the first ten of a kind are used", () => {
    const plan = timingPlan(pagesOf("mdn", 40))
    const names = plan.filter((call) => call.loads === 10).map((call) => call.pages.map((page) => page.name))
    expect(names).toEqual([
      ["mdn0", "mdn1", "mdn2", "mdn3", "mdn4"],
      ["mdn5", "mdn6", "mdn7", "mdn8", "mdn9"],
    ])
    expect(new Set(plan.flatMap((call) => call.pages.map((page) => page.name))).size).toBe(10)
  })

  test("leaves out a call its pages cannot fill, kind by kind, in the order the kinds are first met", () => {
    const plan = timingPlan([...pagesOf("act", 3), ...pagesOf("focus", 7)])
    const count = (kind, loads) => plan.filter((call) => call.kind === kind && call.loads === loads).length
    expect([count("act", 1), count("act", 2), count("act", 10), count("act", 20), count("act", 24)]).toEqual([
      3, 3, 0, 0, 0,
    ])
    expect([count("focus", 1), count("focus", 2), count("focus", 10), count("focus", 20), count("focus", 24)]).toEqual([
      7, 7, 1, 0, 1,
    ])
    expect(plan[0].kind).toBe("act")
    expect(timingPlan([])).toEqual([])
  })
})

describe("runTiming", () => {
  const plan = timingPlan(pagesOf("focus", 1))

  test("times each call one at a time and keeps its kind, loads, pages, seconds and whether it ran", async () => {
    let running = 0
    let most = 0
    const call = async () => {
      running += 1
      most = Math.max(most, running)
      await new Promise((done) => setTimeout(done, 5))
      running -= 1
      return { status: 0, result: { findings: [], not_run: [] } }
    }
    const told = []
    const timed = await runTiming({ plan, call, progress: (text) => told.push(text) })
    expect(most).toBe(1)
    expect(timed).toHaveLength(plan.length)
    expect(timed[0]).toMatchObject({ kind: "focus", loads: 1, pages: ["/focus/0"], ran: true })
    expect(timed[0].seconds).toBeGreaterThanOrEqual(0.004)
    expect(told.at(-1)).toBe(`time: ${plan.length} of ${plan.length} calls`)
  })

  test("a call that gave no result did not run, and says why", async () => {
    const call = async () => ({ status: 1, error: { code: "no_json", message: "died\nmore" } })
    const [first] = await runTiming({ plan, call, progress: () => {} })
    expect(first).toMatchObject({ ran: false, why: "no_json: died" })
  })

  test("ends not run when the engine is not there", async () => {
    const entry = { reason: "engine_missing", action: "web-ui-tools-cli engine install" }
    const call = async () => ({ status: 0, result: { findings: [], not_run: [entry] } })
    const error = await runTiming({ plan, call, progress: () => {} }).catch((one) => one)
    expect(error.notRun).toBe(true)
  })
})
