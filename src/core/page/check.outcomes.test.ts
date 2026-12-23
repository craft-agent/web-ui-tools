import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import {
  DESKTOP,
  HOME_URL,
  PHONE,
  checkArgs,
  checkStepResults,
  checked,
  loadReplies,
  loadReply,
  pointsOf,
} from "./check.testing"
import { MAX_EXCERPT } from "./limits"
import { PAGE_CHECKS } from "./schemas"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const
const BLOCKED = { host: "cdn.example.com", port: 443, count: 2, kinds: ["script"] }

describe("a load that did not get ready", () => {
  const failed = {
    outcome: "load_failed" as const,
    detail: "Timeout 30000ms exceeded",
    status: null,
    final_url: null,
    page_errors: ["Error: before the stop"],
  }

  test("is a whole-load not_run, and still reports its errors and its requests", async () => {
    const result = await checked([loadReply(1, failed)])
    expect(result.not_run).toEqual([{ reason: "load_failed", ...LOAD, detail: "Timeout 30000ms exceeded" }])
    expect(result.checks).toEqual(["errors", "requests"])
    expect(result.findings).toEqual([
      { check: "errors", rule: "page_error", severity: "fail", ...LOAD, excerpt: "Error: before the stop" },
      { check: "requests", rule: "page_failed", severity: "fail", ...LOAD, excerpt: "Timeout 30000ms exceeded" },
    ])
    expect(result.counts).toEqual({ errors: { fail: 1, warn: 0 }, requests: { fail: 1, warn: 0 } })
  })

  test("says so in a fixed sentence when the driver gave no detail, and names no detail in not_run", async () => {
    const result = await checked([loadReply(1, { outcome: "load_failed", status: null, final_url: null })])
    expect(result.not_run).toEqual([{ reason: "load_failed", ...LOAD }])
    expect(result.findings.map((finding) => finding.excerpt)).toEqual(["The page did not get ready."])
  })

  test("cuts what the driver said to an excerpt", async () => {
    const result = await checked([loadReply(1, { ...failed, detail: "x".repeat(400) })])
    const [entry] = result.not_run
    expect(pointsOf(entry!.detail!)).toBe(MAX_EXCERPT)
    expect(pointsOf(result.findings.find((finding) => finding.rule === "page_failed")!.excerpt!)).toBe(MAX_EXCERPT)
  })

  test("reports a status of 400 or more besides, as the page's own answer", async () => {
    const result = await checked([loadReply(1, { ...failed, status: 503 })])
    expect(result.findings.map((finding) => finding.rule)).toEqual(["page_error", "page_failed", "page_status"])
    expect(result.findings[2]!.excerpt).toBe(`HTTP 503 ${HOME_URL}`)
  })
})

describe("a page that went outside the rule", () => {
  const DETAIL = "The page went to example.com, which is outside the allowed hosts."
  const left = {
    outcome: "redirect_blocked" as const,
    detail: DETAIL,
    status: null,
    final_url: null,
    console: [{ type: "error", text: "said before it left", url: null }],
    blocked: [BLOCKED],
  }

  test("is a whole-load not_run that says where it went, and still reports its errors and its requests", async () => {
    const result = await checked([loadReply(1, left)])
    expect(result.not_run).toEqual([{ reason: "redirect_blocked", ...LOAD, detail: DETAIL }])
    expect(result.checks).toEqual(["errors", "requests"])
    expect(result.findings).toEqual([
      { check: "errors", rule: "console_error", severity: "fail", ...LOAD, excerpt: "said before it left" },
    ])
    expect(result.counts).toEqual({ errors: { fail: 1, warn: 0 }, requests: { fail: 0, warn: 0 } })
    expect(result.blocked).toEqual([BLOCKED])
  })

  test("is no failed page: a subresource that failed before it left is a finding, and `page_failed` is not", async () => {
    const reply = {
      ...left,
      status: 200,
      final_url: HOME_URL,
      http_failures: [{ url: `${HOME_URL}missing.png`, status: 404, kind: "image" }],
    }
    const result = await checked([loadReply(1, reply)])
    expect(result.findings.map((finding) => finding.rule)).toEqual(["console_error", "subresource_status"])
  })

  test("reads no result of a step, even when the reply holds some", async () => {
    const result = await checked([loadReply(1, { ...left, steps: checkStepResults() })])
    expect(result.checks).toEqual(["errors", "requests"])
  })
})

describe("a page that went on while it was read", () => {
  const DETAIL = `The page went on to ${HOME_URL}next while it was read.`
  const gone = {
    outcome: "navigated" as const,
    detail: DETAIL,
    console: [{ type: "error", text: "said before it went on", url: null }],
  }

  test("is a whole-load not_run that says where it went, and still reports its errors and its requests", async () => {
    const result = await checked([loadReply(1, gone)])
    expect(result.not_run).toEqual([{ reason: "navigated", ...LOAD, detail: DETAIL }])
    expect(result.checks).toEqual(["errors", "requests"])
    expect(result.findings).toEqual([
      { check: "errors", rule: "console_error", severity: "fail", ...LOAD, excerpt: "said before it went on" },
    ])
    expect(result.counts).toEqual({ errors: { fail: 1, warn: 0 }, requests: { fail: 0, warn: 0 } })
  })

  test("is no failed page: a subresource that failed before it went on is a finding, and `page_failed` is not", async () => {
    const reply = { ...gone, http_failures: [{ url: `${HOME_URL}missing.png`, status: 404, kind: "image" }] }
    const result = await checked([loadReply(1, reply)])
    expect(result.findings.map((finding) => finding.rule)).toEqual(["console_error", "subresource_status"])
  })

  test("reads no result of a step, even when the reply holds some", async () => {
    const result = await checked([loadReply(1, { ...gone, steps: checkStepResults() })])
    expect(result.checks).toEqual(["errors", "requests"])
  })
})

describe("a load the call did not reach", () => {
  const late = { outcome: "time_limit" as const, detail: "not carried", status: null, final_url: null }

  test("is a not_run without detail, runs no check and reports no finding", async () => {
    const result = await checked([loadReply(1, late)])
    expect(result.not_run).toEqual([{ reason: "time_limit", ...LOAD }])
    expect(result.checks).toEqual([])
    expect(result.findings).toEqual([])
    expect(result.counts).toEqual({})
  })
})

describe("a load that ended at another address", () => {
  const url = `${HOME_URL}login`

  test("is listed with its page, viewport and color scheme, in the plan's order", async () => {
    const result = await checked(
      [loadReply(1, { redirected_to: url }), loadReply(2, { redirected_to: `${HOME_URL}m` })],
      checkArgs({ viewports: [DESKTOP, PHONE] }),
    )
    expect(result.redirected).toEqual([
      { ...LOAD, url },
      { ...LOAD, viewport: PHONE, url: `${HOME_URL}m` },
    ])
  })

  test("is in not_run and in redirected when it did not get ready", async () => {
    const result = await checked([loadReply(1, { outcome: "load_failed", redirected_to: url })])
    expect(result.not_run).toEqual([{ reason: "load_failed", ...LOAD }])
    expect(result.redirected).toEqual([{ ...LOAD, url }])
  })
})

describe("a call with loads of every outcome", () => {
  test("lists the entries in the plan's order and the checks that ran on at least one load", async () => {
    const args = checkArgs({
      pages: [
        { name: "home", url: HOME_URL },
        { name: "about", url: `${HOME_URL}about` },
      ],
      viewports: [DESKTOP, PHONE],
      color_schemes: ["light"],
    })
    const result = await checked(
      [
        loadReply(1, { page_errors: ["boom"] }),
        loadReply(2, { outcome: "time_limit", status: null, final_url: null }),
        loadReply(3, { outcome: "redirect_blocked", detail: "away", status: null, final_url: null }),
        loadReply(4, { outcome: "load_failed", status: null, final_url: null }),
      ],
      args,
    )
    expect(result.not_run.map(({ reason, page, viewport }) => [reason, page, viewport])).toEqual([
      ["time_limit", "home", PHONE],
      ["redirect_blocked", "about", DESKTOP],
      ["load_failed", "about", PHONE],
    ])
    expect(result.checks).toEqual([...PAGE_CHECKS])
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      accessibility: { fail: 0, warn: 0 },
      focus: { fail: 0, warn: 0 },
      errors: { fail: 1, warn: 0 },
      requests: { fail: 1, warn: 0 },
      images: { fail: 0, warn: 0 },
    })
  })

  test("lists no check when no load ran one", async () => {
    const result = await checked(
      loadReplies(2, () => ({ outcome: "time_limit", status: null, final_url: null })),
      checkArgs({ viewports: [DESKTOP, PHONE] }),
    )
    expect(result.checks).toEqual([])
    expect(result.counts).toEqual({})
    expect(result.not_run).toHaveLength(2)
  })
})
