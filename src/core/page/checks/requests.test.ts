import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../../engine/engine.testing"
import { HOME_URL, checkArgs, checked, loadReply, pointsOf } from "../check.testing"
import { MAX_EXCERPT } from "../limits"
import type { DriverLoadReply } from "../protocol"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: "1280x800", color_scheme: "light" } as const
const IMAGE = "http://localhost:3000/logo.png"

/** The findings of the `requests` check for one load. */
async function requestsOf(patch: Partial<DriverLoadReply>, args = checkArgs()) {
  const result = await checked([loadReply(1, patch)], args)
  return result.findings.filter((finding) => finding.check === "requests")
}

describe("the requests check", () => {
  test("reports a page that answered with an HTTP error as a failure, naming its final URL", async () => {
    expect(await requestsOf({ status: 404, final_url: `${HOME_URL}missing` })).toEqual([
      { check: "requests", rule: "page_status", severity: "fail", ...LOAD, excerpt: `HTTP 404 ${HOME_URL}missing` },
    ])
  })

  test("names the page's own URL when the reply has no final URL", async () => {
    const url = `${HOME_URL}about`
    const args = checkArgs({ pages: [{ name: "home", url }] })
    const [found] = await requestsOf({ status: 500, final_url: null }, args)
    expect(found!.excerpt).toBe(`HTTP 500 ${url}`)
  })

  test("reports no page failure for a status under 400, or for none", async () => {
    expect(await requestsOf({ status: 399 })).toEqual([])
    expect(await requestsOf({ status: null })).toEqual([])
  })

  test("reports each document the page went on to that answered with an HTTP error, after the page's own", async () => {
    const found = await requestsOf({
      status: 404,
      final_url: `${HOME_URL}missing`,
      went_on_statuses: [
        { url: `${HOME_URL}gone`, status: 410 },
        { url: `${HOME_URL}broken`, status: 500 },
      ],
    })
    expect(found.map(({ rule, severity, excerpt }) => [rule, severity, excerpt])).toEqual([
      ["page_status", "fail", `HTTP 404 ${HOME_URL}missing`],
      ["page_status", "fail", `HTTP 410 ${HOME_URL}gone`],
      ["page_status", "fail", `HTTP 500 ${HOME_URL}broken`],
    ])
  })

  test("counts the statuses of such documents that the driver left out as failures", async () => {
    const result = await checked([
      loadReply(1, {
        went_on_statuses: [{ url: `${HOME_URL}gone`, status: 404 }],
        cut: { went_on_statuses: 2, failed_requests: 1 },
      }),
    ])
    expect(result.counts.requests).toEqual({ fail: 3, warn: 1 })
    expect(result.cut).toEqual({ findings: 3 })
  })

  test("reports a subresource that answered with an HTTP error as a warning", async () => {
    expect(await requestsOf({ http_failures: [{ url: IMAGE, status: 404, kind: "image" }] })).toEqual([
      { check: "requests", rule: "subresource_status", severity: "warn", ...LOAD, excerpt: `HTTP 404 ${IMAGE}` },
    ])
  })

  test("reports a subresource that failed as a warning", async () => {
    expect(
      await requestsOf({ failed_requests: [{ url: IMAGE, error: "net::ERR_CONNECTION_REFUSED", kind: "image" }] }),
    ).toEqual([
      {
        check: "requests",
        rule: "subresource_failed",
        severity: "warn",
        ...LOAD,
        excerpt: `net::ERR_CONNECTION_REFUSED ${IMAGE}`,
      },
    ])
  })

  test("gives the rules in the order of the page's, then the subresources' answers, then the failed ones", async () => {
    const found = await requestsOf({
      status: 500,
      failed_requests: [{ url: IMAGE, error: "net::ERR_FAILED", kind: "image" }],
      http_failures: [{ url: IMAGE, status: 404, kind: "image" }],
    })
    expect(found.map(({ rule }) => rule)).toEqual(["page_status", "subresource_status", "subresource_failed"])
  })

  test("collapses a repeat of the same request into one finding with its count", async () => {
    const failure = { url: IMAGE, status: 404, kind: "image" }
    const found = await requestsOf({ http_failures: [failure, { ...failure, url: `${IMAGE}?2` }, failure, failure] })
    expect(found.map(({ excerpt, count }) => [excerpt, count])).toEqual([
      [`HTTP 404 ${IMAGE}`, 3],
      [`HTTP 404 ${IMAGE}?2`, undefined],
    ])
  })

  test("counts what the driver's own bounds left out as warnings, and says so in cut", async () => {
    const result = await checked([
      loadReply(1, {
        http_failures: [{ url: IMAGE, status: 404, kind: "image" }],
        cut: { http_failures: 3, failed_requests: 1 },
      }),
    ])
    expect(result.counts.requests).toEqual({ fail: 0, warn: 5 })
    expect(result.findings).toHaveLength(1)
    expect(result.cut).toEqual({ findings: 4 })
  })

  test("cuts a URL of the page to an excerpt of 200 code points", async () => {
    const url = `http://localhost:3000/${"é".repeat(280)}`
    const [found] = await requestsOf({ http_failures: [{ url, status: 500, kind: "image" }] })
    expect(pointsOf(found!.excerpt!)).toBe(MAX_EXCERPT)
    expect(found!.excerpt!.endsWith("…")).toBe(true)
  })
})
