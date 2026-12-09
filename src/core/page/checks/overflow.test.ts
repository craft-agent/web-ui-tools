import { afterEach, describe, expect, test } from "bun:test"
import { cut } from "../../describe"
import { removeTempDirs } from "../../engine/engine.testing"
import {
  DESKTOP,
  PHONE,
  checkArgs,
  checkStepResults,
  checked,
  loadReply,
  overflowResult,
  stepError,
} from "../check.testing"
import { MAX_EXCERPT } from "../limits"
import type { DriverStepResult } from "../protocol"
import { PAGE_CHECKS } from "../schemas"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const
const FINDING = { ...LOAD, check: "overflow", severity: "fail", rule: "horizontal_overflow" } as const

function withOverflow(n: number, step: DriverStepResult) {
  return loadReply(n, { steps: checkStepResults({ overflow: step }) })
}

describe("overflow", () => {
  test("gives each element's selector and opening markup, and counts the rest", async () => {
    const offenders = [
      { selector: "#wide", markup: '<div id="wide">' },
      { selector: "body > article", markup: "<article>" },
    ]
    const result = await checked([
      withOverflow(1, overflowResult({ layoutWidth: 1280, contentWidth: 1300, offenders, more: 6 })),
    ])
    expect(result.findings).toEqual(
      offenders.map(({ selector, markup }) => ({ ...FINDING, selector, excerpt: markup })),
    )
    expect(result.counts.overflow).toEqual({ fail: 8, warn: 0 })
    expect(result.cut).toEqual({ findings: 6 })
  })

  test("reports the two widths when it could not name an element", async () => {
    const result = await checked([withOverflow(1, overflowResult({ layoutWidth: 1280, contentWidth: 1282 }))])
    expect(result.findings).toEqual([{ ...FINDING, excerpt: "Content 1282 pixels wide in a layout 1280 pixels wide." }])
  })

  test("allows one pixel of difference at the layout and touch viewport edges", async () => {
    const result = await checked(
      [withOverflow(1, overflowResult({ layoutWidth: 376, contentWidth: 377 }))],
      checkArgs({ viewports: [PHONE] }),
    )
    expect(result.findings).toEqual([])
    expect(result.counts.overflow).toEqual({ fail: 0, warn: 0 })
  })

  test("names a layout wider than the viewport only at touch sizes, together with overflow if both apply", async () => {
    const wide = overflowResult({ layoutWidth: 980, contentWidth: 990 })
    const notTouch = "375x812"
    const result = await checked(
      [withOverflow(1, wide), withOverflow(2, wide)],
      checkArgs({ viewports: [PHONE, notTouch], color_schemes: ["light"] }),
    )
    expect(result.findings).toEqual([
      { ...FINDING, viewport: PHONE, excerpt: "Content 990 pixels wide in a layout 980 pixels wide." },
      {
        ...FINDING,
        viewport: PHONE,
        rule: "layout_wider_than_viewport",
        excerpt: "Laid out 980 pixels wide in a viewport 375 pixels wide.",
      },
      { ...FINDING, viewport: notTouch, excerpt: "Content 990 pixels wide in a layout 980 pixels wide." },
    ])
  })

  test("a wide touch layout need not overflow", async () => {
    const result = await checked(
      [withOverflow(1, overflowResult({ layoutWidth: 980, contentWidth: 980 }))],
      checkArgs({ viewports: [PHONE] }),
    )
    expect(result.findings).toEqual([
      {
        ...FINDING,
        viewport: PHONE,
        rule: "layout_wider_than_viewport",
        excerpt: "Laid out 980 pixels wide in a viewport 375 pixels wide.",
      },
    ])
  })

  test("cuts the selector and markup separately to excerpts", async () => {
    const selector = `#${"猫".repeat(MAX_EXCERPT)}`
    const markup = `<div data-name="${"😀".repeat(MAX_EXCERPT)}">`
    const result = await checked([
      withOverflow(1, overflowResult({ layoutWidth: 1280, contentWidth: 1300, offenders: [{ selector, markup }] })),
    ])
    expect(result.findings).toEqual([
      { ...FINDING, selector: cut(selector, MAX_EXCERPT), excerpt: cut(markup, MAX_EXCERPT) },
    ])
  })

  test("a failed step is not counted as a check that ran, and its detail is cut", async () => {
    const error = "error ".repeat(MAX_EXCERPT)
    const result = await checked([withOverflow(1, stepError(error))])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "overflow", reason: "check_failed", detail: cut(error, MAX_EXCERPT) },
    ])
    expect(result.checks).toEqual(["accessibility", "focus", "errors", "requests", "images"])
    expect(result.counts.overflow).toBeUndefined()
  })

  test.each([
    overflowResult({ added: "page data" }),
    overflowResult({ contentWidth: 10_000_001 }),
    overflowResult({ layoutWidth: 400.5 }),
    overflowResult({ offenders: Array.from({ length: 11 }, () => ({ selector: "#wide", markup: "<div>" })) }),
    overflowResult({ offenders: [{ selector: "x".repeat(4097), markup: "<div>" }] }),
    overflowResult({ offenders: [{ selector: "#wide", markup: "<div>", extra: true }] }),
  ])("an unreadable value is not clean; the check still counts if it ran on another load", async (step) => {
    const result = await checked([withOverflow(1, step), loadReply(2)], checkArgs({ viewports: [DESKTOP, PHONE] }))
    expect(result.not_run).toEqual([
      { ...LOAD, check: "overflow", reason: "check_failed", detail: "The page gave what the check does not read." },
    ])
    expect(result.checks).toEqual([...PAGE_CHECKS])
    expect(result.counts.overflow).toEqual({ fail: 0, warn: 0 })
  })
})
