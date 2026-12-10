import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { DESKTOP, HOME_URL, PHONE, checkArgs, checked, loadReplies, loadReply } from "./check.testing"
import { DEFAULT_LIMIT } from "./limits"
import { loaderSetup } from "./load.testing"
import { DEFAULT_COLOR_SCHEMES, DEFAULT_VIEWPORTS } from "./viewport"

afterEach(removeTempDirs)

const SCHEMES = ["light", "dark"] as const

describe("the order of findings", () => {
  test("goes by page, then viewport, then color scheme, and failures first within a load", async () => {
    const args = checkArgs({
      pages: [
        { name: "home", url: HOME_URL },
        { name: "about", url: `${HOME_URL}about` },
      ],
      viewports: [DESKTOP, PHONE],
      color_schemes: [...SCHEMES],
    })
    const result = await checked(
      loadReplies(8, () => ({
        status: 404,
        final_url: `${HOME_URL}missing`,
        failed_requests: [{ url: "http://localhost:3000/a.png", error: "net::ERR_FAILED", kind: "image" }],
        page_errors: ["Error: boom"],
      })),
      args,
    )
    const loads = ["home", "about"].flatMap((page) =>
      [DESKTOP, PHONE].flatMap((viewport) => SCHEMES.map((scheme) => [page, viewport, scheme])),
    )
    const rules = ["page_error", "page_status", "subresource_failed"]
    expect(
      result.findings.map(({ page, viewport, color_scheme, rule }) => [page, viewport, color_scheme, rule]),
    ).toEqual(loads.flatMap((load) => rules.map((rule) => [...load, rule])))
    expect(result.findings.map(({ severity }) => severity).slice(0, 3)).toEqual(["fail", "fail", "warn"])
  })

  test("puts a load's warnings after its failures, whichever check found them", async () => {
    const result = await checked([
      loadReply(1, {
        http_failures: [{ url: "http://localhost:3000/a.png", status: 404, kind: "image" }],
        page_errors: ["Error: boom"],
        status: 500,
      }),
    ])
    expect(result.findings.map(({ check, severity }) => [check, severity])).toEqual([
      ["errors", "fail"],
      ["requests", "fail"],
      ["requests", "warn"],
    ])
  })
})

describe("what the report says the call was held to", () => {
  test("is the arguments' viewports and color schemes, as they were written", async () => {
    const args = checkArgs({ viewports: [PHONE, DESKTOP], color_schemes: ["dark", "light"] })
    const result = await checked(
      loadReplies(4, () => ({})),
      args,
    )
    expect(result.viewports).toEqual([PHONE, DESKTOP])
    expect(result.color_schemes).toEqual(["dark", "light"])
  })

  test("is the settings' when the call names none", async () => {
    const setup = await loaderSetup({ viewports: ["800x600"], color_schemes: ["dark"] })
    const result = await checked([loadReply(1)], checkArgs({ viewports: undefined, color_schemes: undefined }), setup)
    expect(result.viewports).toEqual(["800x600"])
    expect(result.color_schemes).toEqual(["dark"])
  })

  test("is the defaults when neither names any", async () => {
    const result = await checked(
      loadReplies(DEFAULT_VIEWPORTS.length * DEFAULT_COLOR_SCHEMES.length, () => ({})),
      checkArgs({ viewports: undefined, color_schemes: undefined }),
    )
    expect(result.viewports).toEqual([...DEFAULT_VIEWPORTS])
    expect(result.color_schemes).toEqual([...DEFAULT_COLOR_SCHEMES])
  })
})

describe("the counts", () => {
  test("hold zeros for a check that ran and found nothing, and the checks that ran", async () => {
    const result = await checked([loadReply(1)])
    expect(result.checks).toEqual(["overflow", "accessibility", "focus", "errors", "requests", "images"])
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      accessibility: { fail: 0, warn: 0 },
      focus: { fail: 0, warn: 0 },
      errors: { fail: 0, warn: 0 },
      requests: { fail: 0, warn: 0 },
      images: { fail: 0, warn: 0 },
    })
    expect(result.findings).toEqual([])
    expect(result.cut).toBeUndefined()
    expect(result.not_run).toEqual([])
  })

  test("add up over every load, collapsed entries counted once each", async () => {
    const args = checkArgs({ viewports: [DESKTOP, PHONE] })
    const result = await checked(
      [
        loadReply(1, { page_errors: ["a", "a", "b"] }),
        loadReply(2, {
          page_errors: ["a"],
          failed_requests: [{ url: HOME_URL, error: "net::ERR_FAILED", kind: "image" }],
        }),
      ],
      args,
    )
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      accessibility: { fail: 0, warn: 0 },
      focus: { fail: 0, warn: 0 },
      errors: { fail: 3, warn: 0 },
      requests: { fail: 0, warn: 1 },
      images: { fail: 0, warn: 0 },
    })
  })
})

describe("the limit", () => {
  const fail = (text: string) => ({ page_errors: [text] })
  const failedWith = (url: string) => ({ failed_requests: [{ url, error: "net::ERR_FAILED", kind: "image" }] })
  /** Two loads, each with a failure and a warning: f1, w1, f2, w2. */
  const REPLIES = [
    loadReply(1, { ...fail("f1"), ...failedWith("w1") }),
    loadReply(2, { ...fail("f2"), ...failedWith("w2") }),
  ]
  const TWO_LOADS = checkArgs({ viewports: [DESKTOP, PHONE] })

  test.each([
    [4, ["f1", "w1", "f2", "w2"], undefined],
    [3, ["f1", "w1", "f2"], 1],
    [2, ["f1", "f2"], 2],
    [1, ["f1"], 3],
  ])("a limit of %d leaves out warnings from the last, then failures from the last", async (limit, kept, left) => {
    const result = await checked(REPLIES, { ...TWO_LOADS, limit })
    expect(result.findings.map(({ excerpt }) => excerpt?.split(" ").pop())).toEqual(kept)
    expect(result.cut).toEqual(left === undefined ? undefined : { findings: left })
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      accessibility: { fail: 0, warn: 0 },
      focus: { fail: 0, warn: 0 },
      errors: { fail: 2, warn: 0 },
      requests: { fail: 0, warn: 2 },
      images: { fail: 0, warn: 0 },
    })
  })

  test("is 50 when left out, and the counts stay whole", async () => {
    const texts = (kind: string) => Array.from({ length: 50 }, (_, index) => `${kind} ${index}`)
    const result = await checked([
      loadReply(1, {
        page_errors: texts("page"),
        console: texts("console").map((text) => ({ type: "error", text, url: null })),
      }),
    ])
    expect(result.findings).toHaveLength(DEFAULT_LIMIT)
    expect(result.cut).toEqual({ findings: 100 - DEFAULT_LIMIT })
    expect(result.counts.errors).toEqual({ fail: 100, warn: 0 })
  })
})
