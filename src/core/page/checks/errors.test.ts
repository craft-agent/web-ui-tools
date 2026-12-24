import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../../engine/engine.testing"
import { HOME_URL, checkArgs, checked, loadReply, pointsOf } from "../check.testing"
import { MAX_EXCERPT } from "../limits"
import type { DriverLoadReply } from "../protocol"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: "1280x800", color_scheme: "light" } as const
const FAILED_LINE = "Failed to load resource: the server responded with a status of 500 ()"
const SCRIPT = "http://localhost:3000/app.js"

function consoleError(text: string, url: string | null = null): DriverLoadReply["console"][number] {
  return { type: "error", text, url }
}

/** The findings of the `errors` check for one load. */
async function errorsOf(patch: Partial<DriverLoadReply>, ignore?: string[]) {
  const result = await checked([loadReply(1, patch)], checkArgs({ ignore_console: ignore }))
  return result.findings.filter((finding) => finding.check === "errors")
}

describe("the errors check", () => {
  test("reports an uncaught error of the page as a failure", async () => {
    expect(await errorsOf({ page_errors: ["Error: boom"] })).toEqual([
      { check: "errors", rule: "page_error", severity: "fail", ...LOAD, excerpt: "Error: boom" },
    ])
  })

  test("reports a console error as a failure, after the page's errors", async () => {
    const found = await errorsOf({ console: [consoleError("It broke")], page_errors: ["Error: boom"] })
    expect(found.map(({ rule, excerpt }) => [rule, excerpt])).toEqual([
      ["page_error", "Error: boom"],
      ["console_error", "It broke"],
    ])
    expect(found.every(({ severity }) => severity === "fail")).toBe(true)
  })

  test("leaves out a console message that holds an ignore_console text, by plain, case-sensitive match", async () => {
    const console = [consoleError("Deprecated API used"), consoleError("The real fault"), consoleError("a.b(c)")]
    expect((await errorsOf({ console }, ["Deprecated", "a.b(c"])).map(({ excerpt }) => excerpt)).toEqual([
      "The real fault",
    ])
    expect(await errorsOf({ console: [consoleError("Deprecated API used")] }, ["deprecated"])).toHaveLength(1)
    expect(await errorsOf({ console: [consoleError("a.b(c)")] }, [".*"])).toHaveLength(1)
  })

  test("does not count what ignore_console left out", async () => {
    const result = await checked(
      [loadReply(1, { console: [consoleError("noise"), consoleError("fault")] })],
      checkArgs({ ignore_console: ["noise"] }),
    )
    expect(result.counts.errors).toEqual({ fail: 1, warn: 0 })
  })

  test("collapses a repeat of the same error into one finding with its count", async () => {
    const found = await errorsOf({
      page_errors: ["Error: again", "Error: other", "Error: again", "Error: again"],
      console: [consoleError("Error: again")],
    })
    expect(found.map(({ rule, excerpt, count }) => [rule, excerpt, count])).toEqual([
      ["page_error", "Error: again", 3],
      ["page_error", "Error: other", undefined],
      ["console_error", "Error: again", undefined],
    ])
    expect("count" in found[1]!).toBe(false)
  })

  test("counts what the driver's own bounds left out, and says so in cut", async () => {
    const result = await checked([loadReply(1, { page_errors: ["Error: boom"], cut: { page_errors: 4, console: 2 } })])
    expect(result.counts.errors).toEqual({ fail: 7, warn: 0 })
    expect(result.findings).toHaveLength(1)
    expect(result.cut).toEqual({ findings: 6 })
  })

  test("cuts a text of the page to an excerpt of 200 code points, an ellipsis included", async () => {
    const long = "🙂".repeat(300)
    const [error, line] = await errorsOf({ page_errors: [long], console: [consoleError(`${"é".repeat(250)}!`)] })
    for (const finding of [error!, line!]) {
      expect(pointsOf(finding.excerpt!)).toBe(MAX_EXCERPT)
      expect(finding.excerpt!.endsWith("…")).toBe(true)
    }
    expect(error!.excerpt).toBe(`${"🙂".repeat(MAX_EXCERPT - 1)}…`)
  })

  test("matches an ignore_console text against the whole message, not its excerpt", async () => {
    const text = `${"x".repeat(250)}TAIL`
    expect(await errorsOf({ console: [consoleError(text)] }, ["TAIL"])).toEqual([])
  })
})

describe("the browser's own line about a request", () => {
  const listedFailure = { url: SCRIPT, status: 500, kind: "script" }
  const NOT_FAILED = { status: 200, final_url: HOME_URL }
  const PAGE_404 = { status: 404, final_url: `${HOME_URL}missing` }
  const wentOnTo500 = { url: `${HOME_URL}gone`, status: 500 }

  const DROPPED: [string, Partial<DriverLoadReply>, DriverLoadReply["console"][number]][] = [
    ["a response with an HTTP error", { http_failures: [listedFailure] }, consoleError(FAILED_LINE, SCRIPT)],
    [
      "a request that failed",
      { failed_requests: [{ url: SCRIPT, error: "net::ERR_FAILED", kind: "script" }] },
      consoleError("Failed to load resource: net::ERR_FAILED", SCRIPT),
    ],
    [
      "the page's final URL when it answered with an HTTP error",
      PAGE_404,
      consoleError(FAILED_LINE, `${HOME_URL}missing`),
    ],
    [
      "the page's own URL when it did not get ready",
      { outcome: "load_failed", status: null, final_url: null },
      consoleError("Failed to load resource: net::ERR_CONNECTION_REFUSED", HOME_URL),
    ],
    [
      "the page's own URL when it answered with an HTTP error",
      { ...PAGE_404, final_url: null },
      consoleError(FAILED_LINE, HOME_URL),
    ],
    [
      "a document the page went on to that answered with an HTTP error",
      { ...NOT_FAILED, went_on_statuses: [wentOnTo500] },
      consoleError(FAILED_LINE, wentOnTo500.url),
    ],
    [
      "a URL of a host and port the rule stopped",
      { ...NOT_FAILED, blocked: [{ host: "cdn.example.com", port: 443, count: 1, kinds: ["script"] }] },
      consoleError("Failed to load resource: net::ERR_FAILED", "https://CDN.example.com/lib.js"),
    ],
  ]

  test.each(DROPPED)("is no finding when it names %s", async (_, patch, line) => {
    expect(await errorsOf({ ...patch, console: [line] })).toEqual([])
  })

  const KEPT: [string, Partial<DriverLoadReply>, DriverLoadReply["console"][number]][] = [
    [
      "a URL the report does not list",
      { http_failures: [listedFailure] },
      consoleError(FAILED_LINE, `${SCRIPT}?other`),
    ],
    ["no URL", { http_failures: [listedFailure] }, consoleError(FAILED_LINE, null)],
    ["another message about a listed URL", { http_failures: [listedFailure] }, consoleError("It broke", SCRIPT)],
    [
      "a document the page went on to, in another message",
      { went_on_statuses: [wentOnTo500] },
      consoleError("It broke", wentOnTo500.url),
    ],
    ["the page's URL while the page itself did not fail", NOT_FAILED, consoleError(FAILED_LINE, HOME_URL)],
    [
      "a port the rule did not stop on a blocked host",
      { blocked: [{ host: "cdn.example.com", port: 443, count: 1, kinds: [] }] },
      consoleError(FAILED_LINE, "https://cdn.example.com:8443/lib.js"),
    ],
    ["a URL that is none", {}, consoleError(FAILED_LINE, "not a url")],
  ]

  test.each(KEPT)("is kept when it names %s", async (_, patch, line) => {
    const found = await errorsOf({ ...patch, console: [line] })
    expect(found.map(({ rule }) => rule)).toEqual(["console_error"])
  })

  test("compares the page's URL as the reply cuts it, when the URL is long", async () => {
    const url = `${HOME_URL}${"a".repeat(400)}`
    const args = checkArgs({ pages: [{ name: "home", url }] })
    const cutUrl = `${Array.from(url).slice(0, 299).join("")}…`
    const result = await checked(
      [loadReply(1, { status: 404, final_url: null, console: [consoleError(FAILED_LINE, cutUrl)] })],
      args,
    )
    expect(result.findings.map(({ rule }) => rule)).toEqual(["page_status"])
  })
})
