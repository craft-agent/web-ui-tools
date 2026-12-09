import { Buffer } from "node:buffer"
import { afterEach, describe, expect, test } from "bun:test"
import { MAX_PAGE_NAME } from "./arguments"
import { removeTempDirs } from "../engine/engine.testing"
import { DESKTOP, HOME_URL, PHONE, checkArgs, checked, loadReplies } from "./check.testing"
import { MAX_EXCERPT, MAX_LIMIT, MAX_RESULT_BYTES } from "./limits"
import type { DriverLoadReply } from "./protocol"
import type { PageReadInput, PageReadOutput } from "./schemas"

afterEach(removeTempDirs)

const ENTRIES = 50
/** The longest page name a call may give, which makes every finding longer. */
const LONG_NAME = "p".repeat(MAX_PAGE_NAME)
/** Fewer bytes than any finding of these tests takes: one more cut would leave more room than this. */
const SMALLEST_FINDING_BYTES = 300

/** A call of one page at two viewports, so two loads, with every finding the call may return. */
function twoLoads(patch: Partial<PageReadInput> = {}): PageReadInput {
  return checkArgs({
    pages: [{ name: LONG_NAME, url: HOME_URL }],
    viewports: [DESKTOP, PHONE],
    limit: MAX_LIMIT,
    ...patch,
  })
}

const bytesOf = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8")

/** `ENTRIES` texts that differ from their first characters on and fill an excerpt, so nothing collapses. */
function texts(kind: string, filler = "x"): string[] {
  return Array.from({ length: ENTRIES }, (_, index) => `${kind}-${index} ${filler.repeat(MAX_EXCERPT)}`)
}

/** Fifty page errors and fifty console errors, which fail. */
function failures(kind: string, filler?: string): Partial<DriverLoadReply> {
  return {
    page_errors: texts(`${kind}-page`, filler),
    console: texts(`${kind}-console`, filler).map((text) => ({ type: "error", text, url: null })),
  }
}

/** Fifty responses and fifty failures of subresources, which warn. */
function warnings(kind: string): Partial<DriverLoadReply> {
  return {
    http_failures: texts(`${kind}-http`).map((url) => ({ url, status: 500, kind: "image" })),
    failed_requests: texts(`${kind}-failed`).map((url) => ({ url, error: "net::ERR_FAILED", kind: "image" })),
  }
}

function severities(result: PageReadOutput, severity: "fail" | "warn"): number {
  return result.findings.filter((finding) => finding.severity === severity).length
}

/** The first word of each excerpt, which names where the finding came from. */
function originsOf(result: PageReadOutput): string[] {
  return result.findings.map((finding) => finding.excerpt!.split(" ")[0]!)
}

describe("the byte budget", () => {
  test("keeps the whole result within the budget, leaving warnings out before failures", async () => {
    const result = await checked(
      loadReplies(2, (index) => ({
        page_errors: texts(`l${index}-page`),
        ...(index === 0 && warnings("l0")),
        ...(index === 1 && warnings("l1")),
      })),
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(severities(result, "fail")).toBe(2 * ENTRIES)
    expect(severities(result, "warn")).toBeGreaterThan(0)
    expect(severities(result, "warn")).toBeLessThan(2 * ENTRIES)
    expect(result.cut).toEqual({ findings: 300 - result.findings.length })
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      errors: { fail: 100, warn: 0 },
      requests: { fail: 0, warn: 200 },
      images: { fail: 0, warn: 0 },
    })
  })

  test("stops cutting as soon as the result fits", async () => {
    const result = await checked(
      loadReplies(2, (index) => ({ page_errors: texts(`l${index}-page`), ...warnings(`l${index}`) })),
      twoLoads(),
    )
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(bytesOf(result)).toBeGreaterThan(MAX_RESULT_BYTES - SMALLEST_FINDING_BYTES)
  })

  test("cuts a failure only when no warning is left, the last first, and keeps the rest in order", async () => {
    const result = await checked(
      loadReplies(2, (index) => ({ ...failures(`l${index}`), ...(index === 0 && warnings("l0")) })),
      twoLoads(),
    )
    const kept = result.findings.length
    const order = [0, 1]
      .flatMap((load) => [`l${load}-page`, `l${load}-console`])
      .flatMap((kind) => Array.from({ length: ENTRIES }, (_, index) => `${kind}-${index}`))
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(kept).toBeLessThan(4 * ENTRIES)
    expect(severities(result, "warn")).toBe(0)
    expect(originsOf(result)).toEqual(order.slice(0, kept))
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      errors: { fail: 200, warn: 0 },
      requests: { fail: 0, warn: 100 },
      images: { fail: 0, warn: 0 },
    })
    expect(result.cut).toEqual({ findings: 300 - kept })
  })

  test("counts bytes of UTF-8, not characters", async () => {
    const result = await checked(
      loadReplies(2, (index) => failures(`l${index}`, "日")),
      twoLoads(),
    )
    expect(JSON.stringify(result).length).toBeLessThan(bytesOf(result))
    expect(bytesOf(result)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    expect(result.cut!.findings).toBeGreaterThan(0)
  })

  test("adds what the limit left out to what the budget did", async () => {
    const result = await checked(
      loadReplies(2, (index) => failures(`l${index}`)),
      twoLoads({ limit: 20 }),
    )
    expect(result.findings).toHaveLength(20)
    expect(result.cut).toEqual({ findings: 4 * ENTRIES - 20 })
  })

  test("leaves a result that fits to the limit", async () => {
    const result = await checked(
      loadReplies(1, () => failures("l", "")),
      checkArgs({ limit: ENTRIES }),
    )
    expect(result.findings).toHaveLength(ENTRIES)
    expect(bytesOf(result)).toBeLessThan(MAX_RESULT_BYTES)
    expect(result.cut).toEqual({ findings: ENTRIES })
  })
})
