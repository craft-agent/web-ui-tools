import { describe, expect, test } from "bun:test"
import { Buffer } from "node:buffer"
import { MAX_NOT_RUN, MAX_RESULT_BYTES } from "../../page/limits"
import { fitResult } from "./fit"
import { COMPARE_NOTE, type ComparedPair, type ScreenshotCompareOutput } from "./schemas"

/** A name whose JSON is twice as long as the name: each of its characters is a quote, which JSON escapes. */
const quoted = (index: number): string => `${'"'.repeat(250)}${index}.png`

/** The size of every image of these tests. */
const SIZE = { width: 1280, height: 800 }

/** A pair named after `index`, changed or not. */
function pairOf(index: number, changed: boolean): ComparedPair {
  return {
    name: quoted(index),
    baseline: SIZE,
    current: SIZE,
    pixels: 1_024_000,
    changed_pixels: changed ? 1_000 : 0,
    changed_ratio: changed ? 0.001 : 0,
    image: changed ? `/out/comparisons/20260102-030405/${index}` : null,
  }
}

/** A whole result with the given lists, and counts that say how many each holds. */
function resultOf(lists: {
  changed?: number
  unchanged?: number
  onlyBaseline?: number
  onlyCurrent?: number
  failed?: number
  notRun?: number
}): ScreenshotCompareOutput {
  const { changed = 0, unchanged = 0, onlyBaseline = 0, onlyCurrent = 0, failed = 0, notRun = 0 } = lists
  const each = (count: number) => Array.from({ length: count }, (_, index) => index)
  return {
    report_version: 1,
    threshold: 0,
    baseline_dir: "/baseline",
    current_dir: "/current",
    folder: null,
    manifest: null,
    pairs: [...each(changed).map((i) => pairOf(i, true)), ...each(unchanged).map((i) => pairOf(1_000 + i, false))],
    only_baseline: each(onlyBaseline).map((i) => quoted(2_000 + i)),
    only_current: each(onlyCurrent).map((i) => quoted(3_000 + i)),
    failed: each(failed).map((i) => ({
      name: quoted(4_000 + i),
      reason: "damaged" as const,
      side: "baseline" as const,
    })),
    not_run: each(notRun).map((i) => ({ name: quoted(5_000 + i), reason: "time_limit" as const })),
    counts: {
      changed,
      unchanged,
      only_baseline: onlyBaseline,
      only_current: onlyCurrent,
      failed,
      not_run: notRun,
    },
    note: COMPARE_NOTE,
  }
}

const bytesOf = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), "utf8")

describe("a result within the budget", () => {
  test("is returned whole, with no cut", () => {
    const result = resultOf({ changed: 3, unchanged: 3, onlyBaseline: 2, onlyCurrent: 2, failed: 1, notRun: 1 })
    const fitted = fitResult(result)
    expect(fitted).toEqual(result)
    expect(fitted).not.toHaveProperty("cut")
  })
})

describe("a result past the budget", () => {
  test("loses its unchanged pairs first, from the end, and only as many as it must", () => {
    const result = resultOf({ changed: 10, unchanged: 100 })
    const fitted = fitResult(result)
    const left = result.pairs.length - fitted.pairs.length
    expect(left).toBeGreaterThan(0)
    expect(fitted.pairs).toEqual(result.pairs.slice(0, fitted.pairs.length))
    expect(fitted.pairs.filter(({ changed_pixels }) => changed_pixels > 0)).toHaveLength(10)
    expect(fitted.cut).toEqual({ pairs: left })
    expect(bytesOf(fitted)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    const oneMore = { ...fitted, pairs: result.pairs.slice(0, fitted.pairs.length + 1), cut: { pairs: left - 1 } }
    expect(bytesOf(oneMore)).toBeGreaterThan(MAX_RESULT_BYTES)
  })

  test("goes on to only_current, then only_baseline, then not_run, and spares failed and changed pairs while they can stay", () => {
    const result = resultOf({
      changed: 10,
      unchanged: 5,
      onlyBaseline: 100,
      onlyCurrent: 100,
      failed: 100,
      notRun: 100,
    })
    const fitted = fitResult(result)
    const notRunLeft = 100 - fitted.not_run.length
    expect(notRunLeft).toBeGreaterThan(0)
    expect(fitted.cut).toEqual({ pairs: 5, only_baseline: 100, only_current: 100, not_run: notRunLeft })
    expect(fitted.not_run).toEqual(result.not_run.slice(0, fitted.not_run.length))
    expect(fitted.failed).toEqual(result.failed)
    expect(fitted.pairs).toEqual(result.pairs.slice(0, 10))
    expect(bytesOf(fitted)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
  })

  test("takes failed pairs and then the changed pairs with the smallest shares last, keeping what stays in order", () => {
    const result = resultOf({ changed: 200, unchanged: 5, onlyBaseline: 5, onlyCurrent: 5, failed: 100, notRun: 5 })
    const fitted = fitResult(result)
    const kept = fitted.pairs.length
    expect(kept).toBeGreaterThan(0)
    expect(kept).toBeLessThan(200)
    expect(fitted.pairs).toEqual(result.pairs.slice(0, kept))
    expect(fitted.cut).toEqual({
      pairs: 205 - kept,
      only_baseline: 5,
      only_current: 5,
      failed: 100,
      not_run: 5,
    })
    expect(bytesOf(fitted)).toBeLessThanOrEqual(MAX_RESULT_BYTES)
    const oneMore = { ...fitted, pairs: result.pairs.slice(0, kept + 1), cut: { ...fitted.cut, pairs: 204 - kept } }
    expect(bytesOf(oneMore)).toBeGreaterThan(MAX_RESULT_BYTES)
  })

  test("keeps the counts whole, and the rest of the result as it was, with the cut before errors and the note", () => {
    const result = { ...resultOf({ changed: 10, unchanged: 100 }), errors: { images: "internal_error: no room" } }
    const fitted = fitResult(result)
    expect(fitted.counts).toEqual(result.counts)
    expect(fitted.errors).toEqual(result.errors)
    expect(fitted.note).toBe(COMPARE_NOTE)
    const keys = Object.keys(fitted)
    expect(keys.indexOf("cut")).toBe(keys.indexOf("counts") + 1)
    expect(keys.slice(-2)).toEqual(["errors", "note"])
  })

  test("holds not_run to its bound whatever the bytes, and counts the entries it drops", () => {
    const base = resultOf({})
    const result = {
      ...base,
      not_run: Array.from({ length: MAX_NOT_RUN + 1 }, (_, index) => ({
        name: `n${index}.png`,
        reason: "time_limit" as const,
      })),
      counts: { ...base.counts, not_run: MAX_NOT_RUN + 1 },
    }
    const fitted = fitResult(result)
    expect(fitted.not_run).toEqual(result.not_run.slice(0, MAX_NOT_RUN))
    expect(fitted.cut).toEqual({ not_run: 1 })
    expect(fitted.counts.not_run).toBe(MAX_NOT_RUN + 1)
  })

  test("a result that only the shell fills is cut to empty lists, and fits", () => {
    const result = { ...resultOf({ changed: 300 }), baseline_dir: "/" + "d".repeat(MAX_RESULT_BYTES - 200) }
    const fitted = fitResult(result)
    expect(fitted.pairs).toEqual([])
    expect(fitted.cut).toEqual({ pairs: 300 })
  })
})
