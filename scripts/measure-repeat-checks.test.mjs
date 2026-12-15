import { describe, expect, test } from "bun:test"
import { runChecks } from "./measure-repeat-checks.mjs"

const pagesOf = (kind, count) =>
  Array.from({ length: count }, (_, at) => ({
    kind,
    page: `/${kind}/${at}`,
    name: `${kind}${at}`,
    url: `http://localhost/${at}`,
  }))

/** A call whose result lists, for each page and viewport it was given, the findings `findingsOf(name, viewport, calls)` makes. */
function fakeCall(findingsOf) {
  const calls = []
  const call = async (batch, viewports) => {
    calls.push({ pages: batch.map((page) => page.name), viewports })
    const findings = batch.flatMap((page) =>
      viewports.flatMap((viewport) =>
        findingsOf(page.name, viewport, calls.length).map((rule) => ({
          check: "errors",
          rule,
          severity: "fail",
          page: page.name,
          viewport,
          color_scheme: "light",
        })),
      ),
    )
    return { status: 0, result: { findings, not_run: [] } }
  }
  return { call, calls }
}

describe("runChecks", () => {
  test("checks every page passes times, ten pages and the pages' own viewports to a call, and compares the passes", async () => {
    const { call, calls } = fakeCall(() => ["page_error"])
    const pages = [...pagesOf("act", 12), ...pagesOf("focus", 3)]
    const records = await runChecks({ pages, call, passes: 3, jobs: 1, progress: () => {} })
    expect(records).toHaveLength(12 + 3 * 2)
    expect(calls).toHaveLength(3 * 3)
    expect(calls.filter((one) => one.pages.length === 10)).toHaveLength(3)
    expect(calls.filter((one) => one.viewports.length === 1)).toHaveLength(6)
    expect(records.every((record) => record.answers.length === 3 && record.comparison.ran === 3)).toBe(true)
    expect(records.every((record) => record.alone === null)).toBe(true)
    expect(records.find((record) => record.kind === "focus").viewport).toBe("1440x900")
  })

  test("a load that differs between passes is checked again alone, one page and one viewport to a call", async () => {
    let seen = 0
    const { call, calls } = fakeCall((name, viewport) => {
      if (name !== "focus1" || viewport !== "375x812-touch") return []
      seen += 1
      return seen % 2 === 0 ? ["console_error"] : []
    })
    const progress = []
    const records = await runChecks({
      pages: pagesOf("focus", 2),
      call,
      passes: 2,
      jobs: 1,
      progress: (text) => progress.push(text),
    })
    const differing = records.filter((record) => record.comparison.checks.errors.outcome === "differs")
    expect(differing.map((record) => [record.name, record.viewport])).toEqual([["focus1", "375x812-touch"]])
    const alone = calls.slice(2)
    expect(alone).toEqual([
      { pages: ["focus1"], viewports: ["375x812-touch"] },
      { pages: ["focus1"], viewports: ["375x812-touch"] },
    ])
    expect(differing[0].alone.answers).toHaveLength(2)
    expect(differing[0].alone.comparison.checks.errors.outcome).toBe("differs")
    expect(records.filter((record) => record.alone !== null)).toHaveLength(1)
    expect(progress.at(-1)).toBe("checks alone: 1 of 1 loads")
  })

  test("a pass whose call failed is not run, never a difference", async () => {
    let made = 0
    const call = async () => {
      made += 1
      const retried = made === 2 || made === 3
      if (retried) return { status: 1, error: { code: "no_json", message: "died" } }
      return { status: 0, result: { findings: [], not_run: [] } }
    }
    const records = await runChecks({ pages: pagesOf("act", 1), call, passes: 3, jobs: 1, progress: () => {} })
    const [record] = records
    expect(record.answers.filter((answer) => !answer.ran)).toHaveLength(1)
    expect(record.comparison).toMatchObject({ passes: 3, ran: 2 })
    expect(record.comparison.checks.errors.outcome).toBe("same")
    expect(record.alone).toBeNull()
  })
})
