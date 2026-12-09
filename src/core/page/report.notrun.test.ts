import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { accessibilityResult, bytesOf, checkStepResults, checked, loadReply, twoLoads } from "./check.testing"
import { MAX_NOT_RUN, MAX_RESULT_BYTES } from "./limits"
import { MAX_ENTRIES, type DriverLoadReply } from "./protocol"
import type { PageReadOutput } from "./schemas"

afterEach(removeTempDirs)

/** More bytes than any entry of these tests takes: dropping one entry more would leave more room than this. */
const LARGEST_ENTRY_BYTES = 8_000
/** The driver's most entries of one kind, which a load's reply holds. */
const PER_LOAD = MAX_ENTRIES

/** A load's step results whose rules could not decide `count` rules, named `rule-<load>-<index>` and padded to the longest id. */
function undecided(load: number, count: number): Partial<DriverLoadReply> {
  const incomplete = Array.from({ length: count }, (_, index) => ({
    id: `rule-${load}-${index}-`.padEnd(80, "x"),
    nodes: 1,
  }))
  return { steps: checkStepResults({ accessibility: accessibilityResult({ incomplete }) }) }
}

/** `count` blocked hosts, the first the busiest, each of `kinds` kinds of 150 characters. */
function hostsOf(count: number, kinds: number): DriverLoadReply["blocked"] {
  return Array.from({ length: count }, (_, index) => ({
    host: `host-${String(index).padStart(2, "0")}.example.test`,
    port: 443,
    count: count - index,
    kinds: Array.from({ length: kinds }, (_, kind) => `kind-${kind}-`.padEnd(150, "k")),
  }))
}

const ruleOf = (entry: PageReadOutput["not_run"][number]) => entry.rule!
/** The name `undecided` gave a rule, without its padding. */
const nameOf = (rule: string) => rule.split("-").slice(0, 3).join("-")
/** The names of the first `count` entries of two loads that each could not decide `PER_LOAD` rules. */
const firstRules = (count: number) =>
  [1, 2].flatMap((load) => Array.from({ length: PER_LOAD }, (_, index) => `rule-${load}-${index}`)).slice(0, count)

describe("the entries of not_run", () => {
  test("are at most the bound, the first in order, and cut counts the rest", async () => {
    const result = await checked([loadReply(1, undecided(1, 60)), loadReply(2, undecided(2, 60))], twoLoads())
    expect(result.not_run).toHaveLength(MAX_NOT_RUN)
    expect(result.not_run.map(ruleOf).map(nameOf)).toEqual([
      ...Array.from({ length: 60 }, (_, index) => `rule-1-${index}`),
      ...Array.from({ length: 40 }, (_, index) => `rule-2-${index}`),
    ])
    expect(result.cut).toEqual({ not_run: 20 })
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
  })

  test("are whole at the bound, with no cut", async () => {
    const result = await checked(
      [loadReply(1, undecided(1, PER_LOAD)), loadReply(2, undecided(2, PER_LOAD))],
      twoLoads(),
    )
    expect(result.not_run).toHaveLength(MAX_NOT_RUN)
    expect(result.cut).toBeUndefined()
  })

  test("leave no result over the budget with findings and blocked hosts left whole when the entries are what is cut", async () => {
    const result = await checked(
      [
        loadReply(1, { ...undecided(1, PER_LOAD), blocked: hostsOf(50, 6) }),
        loadReply(2, { ...undecided(2, PER_LOAD), blocked: hostsOf(50, 6) }),
      ],
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(bytesOf(result)).toBeGreaterThan(MAX_RESULT_BYTES - LARGEST_ENTRY_BYTES)
    expect(result.blocked).toHaveLength(50)
    expect(result.not_run.length).toBeGreaterThan(0)
    expect(result.not_run.length).toBeLessThan(MAX_NOT_RUN)
    expect(result.cut).toEqual({ not_run: 2 * PER_LOAD - result.not_run.length })
  })
})

describe("the byte budget over the three lists", () => {
  /** Failures of the errors check, each as long as an excerpt allows and none alike. */
  const errors = (load: number) => ({
    page_errors: Array.from({ length: PER_LOAD }, (_, index) => `load-${load}-error-${index} ${"x".repeat(200)}`),
  })

  test("leaves findings out first, with not_run and the blocked hosts whole while that is enough", async () => {
    const result = await checked(
      [
        loadReply(1, { ...errors(1), ...undecided(1, 10), blocked: hostsOf(50, 6) }),
        loadReply(2, { ...errors(2), ...undecided(2, 10), blocked: hostsOf(50, 6) }),
      ],
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.findings.length).toBeGreaterThan(0)
    expect(result.findings.length).toBeLessThan(2 * PER_LOAD)
    expect(result.not_run).toHaveLength(20)
    expect(result.blocked).toHaveLength(50)
    expect(result.cut).toEqual({ findings: 2 * PER_LOAD - result.findings.length })
    expect(result.counts.errors).toEqual({ fail: 2 * PER_LOAD, warn: 0 })
  })

  test("leaves the last entries of not_run out when no finding is left to leave out, and the hosts whole while that is enough", async () => {
    const result = await checked(
      [
        loadReply(1, { ...errors(1), ...undecided(1, PER_LOAD), blocked: hostsOf(50, 6) }),
        loadReply(2, { ...errors(2), ...undecided(2, PER_LOAD), blocked: hostsOf(50, 6) }),
      ],
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.findings).toEqual([])
    expect(result.blocked).toHaveLength(50)
    expect(result.not_run.length).toBeLessThan(MAX_NOT_RUN)
    expect(result.not_run.map(ruleOf).map(nameOf)).toEqual(firstRules(result.not_run.length))
    expect(result.cut).toEqual({
      findings: 2 * PER_LOAD,
      not_run: 2 * PER_LOAD - result.not_run.length,
    })
    expect(result.counts.errors).toEqual({ fail: 2 * PER_LOAD, warn: 0 })
  })

  test("leaves the last blocked hosts out only when no entry of not_run is left, and the result fits", async () => {
    const result = await checked(
      [
        loadReply(1, { ...errors(1), ...undecided(1, PER_LOAD), blocked: hostsOf(50, 20) }),
        loadReply(2, { ...errors(2), ...undecided(2, PER_LOAD), blocked: hostsOf(50, 20) }),
      ],
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.findings).toEqual([])
    expect(result.not_run).toEqual([])
    expect(result.blocked.length).toBeGreaterThan(0)
    expect(result.blocked.length).toBeLessThan(50)
    expect(result.blocked.map(({ host }) => host)).toEqual(
      hostsOf(50, 20)
        .slice(0, result.blocked.length)
        .map(({ host }) => host),
    )
    expect(result.cut).toEqual({
      findings: 2 * PER_LOAD,
      not_run: 2 * PER_LOAD,
      blocked: 50 - result.blocked.length,
    })
    expect(result.counts.errors).toEqual({ fail: 2 * PER_LOAD, warn: 0 })
  })

  test("adds what the bound left out of not_run to what the budget did", async () => {
    const result = await checked(
      [loadReply(1, { ...undecided(1, PER_LOAD), blocked: hostsOf(50, 20) }), loadReply(2, undecided(2, PER_LOAD))],
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.not_run.length).toBeLessThan(MAX_NOT_RUN)
    expect(result.cut!.not_run).toBe(2 * PER_LOAD - result.not_run.length)
    expect(result.not_run.length + result.cut!.not_run!).toBe(2 * PER_LOAD)
  })
})
