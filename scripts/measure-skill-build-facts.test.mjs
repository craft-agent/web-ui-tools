import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CHECK_SCHEMES, CHECK_VIEWPORTS, checkOf, findingsOf } from "./measure-skill-build-facts.mjs"

const NONE = { overflow: 0, accessibility: 0, focus: 0, errors: 0, requests: 0, images: 0 }

/** A reply of the check with four loads: the parts given are laid over an empty result. */
const replyOf = (result) => ({
  status: 0,
  result: {
    viewports: CHECK_VIEWPORTS,
    color_schemes: CHECK_SCHEMES,
    checks: [],
    not_run: [],
    findings: [],
    blocked: [],
    counts: {},
    ...result,
  },
})

describe("findingsOf", () => {
  test("counts the findings of each kind over every load, failures and warnings together", () => {
    const counts = {
      overflow: { fail: 2, warn: 0 },
      accessibility: { fail: 3, warn: 4 },
      focus: { fail: 0, warn: 1 },
      errors: { fail: 1, warn: 0 },
      requests: { fail: 0, warn: 2 },
      images: { fail: 5, warn: 0 },
    }
    expect(findingsOf(replyOf({ counts }))).toEqual({
      loads: 4,
      findings: { overflow: 2, accessibility: 7, focus: 1, errors: 1, requests: 2, images: 5 },
    })
  })

  test("gives 0 for a kind with no finding, also one the reply has no count for", () => {
    const counts = { overflow: { fail: 0, warn: 0 }, errors: { fail: 1, warn: 0 } }
    expect(findingsOf(replyOf({ counts }))).toEqual({ loads: 4, findings: { ...NONE, errors: 1 } })
  })

  test("gives a clean reply as 0 of every kind", () => {
    expect(findingsOf(replyOf({}))).toEqual({ loads: 4, findings: NONE })
  })

  test("is not run when a load did not run, with the reason and where", () => {
    const notRun = [{ reason: "load_failed", page: "page", viewport: "375x812-touch", color_scheme: "dark" }]
    const counts = { overflow: { fail: 1, warn: 0 } }
    expect(findingsOf(replyOf({ not_run: notRun, counts }))).toEqual({ notRun: "load_failed at 375x812-touch, dark" })
  })

  test("is not run when a whole check did not run, and when the engine is missing", () => {
    expect(findingsOf(replyOf({ not_run: [{ check: "images", reason: "check_failed" }] }))).toEqual({
      notRun: "check_failed",
    })
    expect(findingsOf(replyOf({ not_run: [{ check: "overflow", reason: "engine_missing", action: "x" }] }))).toEqual({
      notRun: "engine_missing",
    })
  })

  test("keeps the counts when only one rule could not decide, or the documents of a frame were not checked", () => {
    const notRun = [
      { check: "accessibility", rule: "color-contrast", reason: "undecided" },
      { reason: "frames_not_checked", page: "page" },
    ]
    expect(findingsOf(replyOf({ not_run: notRun }))).toEqual({ loads: 4, findings: NONE })
  })

  test("is not run when the reply has no result, with the first line of the error", () => {
    expect(findingsOf({ status: 1, error: { code: "no_json", message: "it broke\nsecond line" } })).toEqual({
      notRun: "no_json: it broke",
    })
    expect(findingsOf({ status: 1 })).toEqual({ notRun: "no_reply: no result" })
  })
})

describe("checkOf", () => {
  let directory
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "skill-build-facts-"))
    writeFileSync(join(directory, "index.html"), "<!doctype html><title>t</title>")
  })
  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  test("calls the check once on the served page at both viewports and both schemes, and counts the reply", async () => {
    const calls = []
    const callPage = async (pages, options) => {
      calls.push({ pages, options })
      return replyOf({ counts: { focus: { fail: 1, warn: 0 } } })
    }
    const found = await checkOf(directory, "index.html", { callPage })
    expect(found).toEqual({ loads: 4, findings: { ...NONE, focus: 1 } })
    expect(calls).toHaveLength(1)
    expect(calls[0].options).toEqual({ viewports: CHECK_VIEWPORTS, schemes: CHECK_SCHEMES })
    expect(calls[0].pages).toHaveLength(1)
    expect(calls[0].pages[0].url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/index\.html$/)
  })
})
