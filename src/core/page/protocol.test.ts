import { describe, expect, test } from "bun:test"
import {
  DRIVER_PROTOCOL,
  MAX_ENTRIES,
  MAX_LOADS,
  MAX_SOURCES,
  MAX_SOURCE_UNITS,
  MAX_STEPS,
  MAX_TAB_PRESSES,
  MAX_TEXT,
  MAX_VIEWPORT,
  MIN_VIEWPORT,
  driverReplySchema,
  driverRequestSchema,
  replyEntries,
  replyText,
  stepResultSchema,
  stepSchema,
  type DriverLoad,
  type DriverLoadReply,
  type DriverReply,
  type DriverRequest,
} from "./protocol"
import { MAX_PAGE_HOSTS } from "./hosts"

const load: DriverLoad = {
  id: "home-1280x800-light",
  url: "http://localhost:3000/",
  viewport: { width: 1280, height: 800 },
  color_scheme: "light",
  reduced_motion: false,
  touch: false,
  wait_for: "main",
  warm_up: true,
  steps: [
    { kind: "evaluate", script: "() => 1", arg: { a: [1, "b", null] } },
    { kind: "evaluate", script: "(arg, load) => load()", source: "rules" },
    { kind: "tab", max: 20, script: "() => document.activeElement.tagName" },
    { kind: "screenshot", name: "home.png" },
  ],
}

const request: DriverRequest = {
  protocol: DRIVER_PROTOCOL,
  engine_dir: "/state/engine",
  scratch_dir: "/tmp/scratch",
  hosts: ["localhost", "*.localhost"],
  page_timeout_ms: 30_000,
  deadline_ms: 300_000,
  sandbox: true,
  sources: { rules: "/* rules */" },
  loads: [load],
}

const loadReply: DriverLoadReply = {
  id: "home-1280x800-light",
  outcome: "loaded",
  status: 200,
  final_url: "http://localhost:3000/",
  redirects: [],
  redirected_to: null,
  went_on_statuses: [{ url: "http://localhost:3000/gone", status: 404 }],
  ready: { selector: "found", quiet: true, warmed: true },
  console: [{ type: "error", text: "boom", url: null }],
  page_errors: ["TypeError: x"],
  http_failures: [{ url: "http://localhost:3000/a", status: 404, kind: "image" }],
  failed_requests: [{ url: "http://localhost:3000/b", error: "net::ERR_FAILED", kind: "script" }],
  blocked: [{ host: "cdn.example.test", port: 443, count: 2, kinds: ["font", "image"] }],
  dismissed: { dialogs: 1, downloads: 0, popups: 0 },
  steps: [
    { ok: true, kind: "evaluate", value: { a: 1 } },
    { ok: true, kind: "tab", values: ["A", "BUTTON"], presses: 2 },
    { ok: true, kind: "screenshot", path: "/tmp/scratch/home.png", width: 1280, height: 800, cut: false },
    { ok: false, kind: "evaluate", error: "ReferenceError" },
  ],
  cut: { console: 3 },
}

const reply: DriverReply = { protocol: DRIVER_PROTOCOL, browser_version: "140.0.0.0", loads: [loadReply] }

/** A request whose first load is changed by `change`. */
function withLoad(change: Partial<DriverLoad>): unknown {
  return { ...request, loads: [{ ...load, ...change }] }
}

describe("driverRequestSchema", () => {
  test("parses a full request and returns it unchanged", () => {
    expect(driverRequestSchema.parse(request)).toEqual(request)
    expect(driverRequestSchema.parse(JSON.parse(JSON.stringify(request)))).toEqual(request)
  })

  test("requires sandbox, as a boolean", () => {
    const { sandbox: _, ...without } = request
    expect(driverRequestSchema.safeParse(without).success).toBe(false)
    expect(driverRequestSchema.safeParse({ ...request, sandbox: false }).success).toBe(true)
    expect(driverRequestSchema.safeParse({ ...request, sandbox: "true" }).success).toBe(false)
    expect(driverRequestSchema.safeParse({ ...request, sandbox: 1 }).success).toBe(false)
  })

  test("accepts a load without wait_for or steps", () => {
    const { wait_for: _, ...bare } = load
    expect(driverRequestSchema.safeParse(withLoad({ ...bare, steps: [] })).success).toBe(true)
  })

  test.each([
    ["loads", { loads: Array.from({ length: MAX_LOADS }, (_, i) => ({ ...load, id: `l${i}` })) }, true],
    ["loads", { loads: Array.from({ length: MAX_LOADS + 1 }, (_, i) => ({ ...load, id: `l${i}` })) }, false],
    ["loads", { loads: [] }, false],
    ["hosts", { hosts: Array.from({ length: MAX_PAGE_HOSTS }, (_, i) => `h${i}.test`) }, true],
    ["hosts", { hosts: Array.from({ length: MAX_PAGE_HOSTS + 1 }, (_, i) => `h${i}.test`) }, false],
    ["hosts", { hosts: [] }, false],
    ["page_timeout_ms", { page_timeout_ms: 1_000 }, true],
    ["page_timeout_ms", { page_timeout_ms: 999 }, false],
    ["page_timeout_ms", { page_timeout_ms: 120_000 }, true],
    ["page_timeout_ms", { page_timeout_ms: 120_001 }, false],
    ["deadline_ms", { deadline_ms: 1_000 }, true],
    ["deadline_ms", { deadline_ms: 999 }, false],
    ["deadline_ms", { deadline_ms: 600_000 }, true],
    ["deadline_ms", { deadline_ms: 600_001 }, false],
    ["deadline_ms", { deadline_ms: 1_000.5 }, false],
    ["engine_dir", { engine_dir: "" }, false],
    ["scratch_dir", { scratch_dir: "" }, false],
    ["protocol", { protocol: 1 }, false],
  ])("%s: %j is accepted: %p", (_name, change, accepted) => {
    expect(driverRequestSchema.safeParse({ ...request, ...change }).success).toBe(accepted)
  })

  test.each([
    [{ steps: Array.from({ length: MAX_STEPS }, () => ({ kind: "screenshot", name: "a" })) }, true],
    [{ steps: Array.from({ length: MAX_STEPS + 1 }, () => ({ kind: "screenshot", name: "a" })) }, false],
    [{ viewport: { width: MIN_VIEWPORT, height: MAX_VIEWPORT } }, true],
    [{ viewport: { width: MIN_VIEWPORT - 1, height: 800 } }, false],
    [{ viewport: { width: 800, height: MAX_VIEWPORT + 1 } }, false],
    [{ viewport: { width: 800, height: 600.5 } }, false],
    [{ id: "a".repeat(120) }, true],
    [{ id: "a".repeat(121) }, false],
    [{ id: "" }, false],
    [{ url: "" }, false],
    [{ wait_for: "a".repeat(500) }, true],
    [{ wait_for: "a".repeat(501) }, false],
    [{ wait_for: "" }, false],
    [{ color_scheme: "sepia" }, false],
  ])("a load with %j is accepted: %p", (change, accepted) => {
    expect(driverRequestSchema.safeParse(withLoad(change as Partial<DriverLoad>)).success).toBe(accepted)
  })

  test("refuses unknown keys at every level", () => {
    expect(driverRequestSchema.safeParse({ ...request, extra: 1 }).success).toBe(false)
    expect(driverRequestSchema.safeParse(withLoad({ extra: 1 } as never)).success).toBe(false)
    expect(
      driverRequestSchema.safeParse(withLoad({ viewport: { width: 800, height: 600, dpr: 2 } } as never)).success,
    ).toBe(false)
    expect(stepSchema.safeParse({ kind: "screenshot", name: "a", extra: 1 }).success).toBe(false)
  })

  test("refuses duplicate load ids", () => {
    const result = driverRequestSchema.safeParse({ ...request, loads: [load, { ...load }] })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(["loads"])
  })

  test.each<[string, Record<string, unknown>, boolean]>([
    ["one source", { rules: "x" }, true],
    ["no source", {}, true],
    ["as many as a request holds", sourcesOf(MAX_SOURCES), true],
    ["one more", sourcesOf(MAX_SOURCES + 1), false],
    ["a name of 40 characters", { ["a" + "b".repeat(39)]: "x" }, true],
    ["a name of 41 characters", { ["a" + "b".repeat(40)]: "x" }, false],
    ["a name with a digit and an underscore after its first letter", { a_1: "x" }, true],
    ["a name that starts with a digit", { "1a": "x" }, false],
    ["a name that starts with an underscore", { _a: "x" }, false],
    ["a name in upper case", { Rules: "x" }, false],
    ["a name with a dash", { "a-b": "x" }, false],
    ["a text of one unit", { rules: "x" }, true],
    ["an empty text", { rules: "" }, false],
    ["a text that is none", { rules: 1 }, false],
  ])("sources with %s", (_name, sources, accepted) => {
    expect(driverRequestSchema.safeParse({ ...request, sources }).success).toBe(accepted)
  })

  // The text is built in the test: a table's values are printed with a test's name, and megabytes of them stall a runner's log.
  test.each([
    [MAX_SOURCE_UNITS, true],
    [MAX_SOURCE_UNITS + 1, false],
  ])("a source's text of %p units is accepted: %p", (units, accepted) => {
    const sources = { rules: "x".repeat(units) }
    expect(driverRequestSchema.safeParse({ ...request, sources }).success).toBe(accepted)
  })
})

/** `count` sources of the names `s0`, `s1`…. */
function sourcesOf(count: number): Record<string, string> {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [`s${index}`, "x"]))
}

describe("stepSchema", () => {
  test.each([
    [{ kind: "evaluate", script: "() => 1" }, true],
    [{ kind: "evaluate", script: "() => 1", arg: null }, true],
    [{ kind: "evaluate", script: "" }, false],
    [{ kind: "evaluate", script: "() => 1", source: "rules" }, true],
    [{ kind: "evaluate", script: "() => 1", source: "a".repeat(40) }, true],
    [{ kind: "evaluate", script: "() => 1", source: "a".repeat(41) }, false],
    [{ kind: "evaluate", script: "() => 1", source: "" }, false],
    [{ kind: "evaluate", script: "() => 1", source: "Rules" }, false],
    [{ kind: "evaluate", script: "() => 1", source: 1 }, false],
    [{ kind: "tab", max: 1, script: "s", source: "rules" }, false],
    [{ kind: "tab", max: 1, script: "s" }, true],
    [{ kind: "tab", max: MAX_TAB_PRESSES, script: "s" }, true],
    [{ kind: "tab", max: MAX_TAB_PRESSES + 1, script: "s" }, false],
    [{ kind: "tab", max: 0, script: "s" }, false],
    [{ kind: "tab", max: 2, script: "" }, false],
    [{ kind: "screenshot", name: "a" }, true],
    [{ kind: "screenshot", name: "a".repeat(100) }, true],
    [{ kind: "screenshot", name: "a".repeat(101) }, false],
    [{ kind: "screenshot", name: "A" }, false],
    [{ kind: "screenshot", name: "../a" }, false],
    [{ kind: "screenshot", name: ".a" }, false],
    [{ kind: "click", name: "a" }, false],
  ])("%j is accepted: %p", (step, accepted) => {
    expect(stepSchema.safeParse(step).success).toBe(accepted)
  })
})

describe("driverReplySchema", () => {
  test("parses a full reply and returns it unchanged", () => {
    expect(driverReplySchema.parse(JSON.parse(JSON.stringify(reply)))).toEqual(reply)
  })

  test.each(["loaded", "load_failed", "redirect_blocked", "navigated", "time_limit"])(
    "accepts the outcome %s",
    (outcome) => {
      const detail = outcome === "loaded" ? undefined : "why"
      expect(driverReplySchema.safeParse({ ...reply, loads: [{ ...loadReply, outcome, detail }] }).success).toBe(true)
    },
  )

  test("accepts a load that never answered", () => {
    const failed = {
      ...loadReply,
      outcome: "load_failed",
      status: null,
      final_url: null,
      ready: { ...loadReply.ready, selector: null },
    }
    expect(driverReplySchema.safeParse({ ...reply, loads: [failed] }).success).toBe(true)
  })

  test.each([null, "http://localhost:3000/landed"])("accepts %j as where a load was redirected to", (address) => {
    const loads = [{ ...loadReply, redirected_to: address }]
    expect(driverReplySchema.safeParse({ ...reply, loads }).success).toBe(true)
  })

  test("refuses a load that does not say where it was redirected to", () => {
    const { redirected_to: _, ...without } = loadReply
    expect(driverReplySchema.safeParse({ ...reply, loads: [without] }).success).toBe(false)
  })

  test("refuses a load that does not say what the page went on to answered", () => {
    const { went_on_statuses: _, ...without } = loadReply
    expect(driverReplySchema.safeParse({ ...reply, loads: [without] }).success).toBe(false)
  })

  test.each([
    ["an unknown outcome", { outcome: "ok" }],
    [
      "too many statuses of documents the page went on to",
      { went_on_statuses: Array.from({ length: MAX_ENTRIES + 1 }, () => ({ url: "http://a/", status: 404 })) },
    ],
    ["a status of such a document without its address", { went_on_statuses: [{ status: 404 }] }],
    ["an unknown key", { extra: 1 }],
    ["a cut of zero", { cut: { console: 0 } }],
    ["a cut with an unknown key", { cut: { images: 1 } }],
    ["too many console entries", { console: Array.from({ length: MAX_ENTRIES + 1 }, () => loadReply.console[0]) }],
    ["too many redirects", { redirects: Array.from({ length: MAX_ENTRIES + 1 }, () => "http://a/") }],
    ["too many kinds", { blocked: [{ host: "a", port: 1, count: 1, kinds: Array.from({ length: 21 }, () => "k") }] }],
    [
      "too many steps",
      { steps: Array.from({ length: MAX_STEPS + 1 }, () => ({ ok: false, kind: "tab", error: "e" })) },
    ],
    ["too long a text", { page_errors: ["x".repeat(4 * MAX_TEXT + 1)] }],
    ["a float status", { status: 200.5 }],
  ])("refuses %s", (_name, change) => {
    expect(driverReplySchema.safeParse({ ...reply, loads: [{ ...loadReply, ...change }] }).success).toBe(false)
  })

  test("accepts entries and texts at their bounds", () => {
    const edge = {
      page_errors: Array.from({ length: MAX_ENTRIES }, () => "x".repeat(4 * MAX_TEXT)),
      went_on_statuses: Array.from({ length: MAX_ENTRIES }, () => ({ url: "http://a/", status: 500 })),
      cut: {
        console: 1,
        page_errors: 1,
        http_failures: 1,
        failed_requests: 1,
        blocked: 1,
        redirects: 1,
        went_on_statuses: 1,
      },
    }
    expect(driverReplySchema.safeParse({ ...reply, loads: [{ ...loadReply, ...edge }] }).success).toBe(true)
  })

  test("refuses more loads than a request holds, and another protocol", () => {
    const loads = Array.from({ length: MAX_LOADS + 1 }, () => loadReply)
    expect(driverReplySchema.safeParse({ ...reply, loads }).success).toBe(false)
    expect(driverReplySchema.safeParse({ ...reply, protocol: 1 }).success).toBe(false)
  })
})

describe("stepResultSchema", () => {
  test.each([
    [{ ok: true, kind: "evaluate", value: null }, true],
    [{ ok: true, kind: "tab", values: [], presses: 0 }, true],
    [{ ok: true, kind: "tab", values: Array.from({ length: MAX_TAB_PRESSES + 1 }, () => 1), presses: 201 }, false],
    [{ ok: true, kind: "screenshot", path: "/a.png", width: 1, height: 2, cut: true }, true],
    [{ ok: true, kind: "screenshot", path: "x".repeat(4_097), width: 1, height: 2, cut: true }, false],
    [{ ok: false, kind: "screenshot", error: "e" }, true],
    [{ ok: false, kind: "click", error: "e" }, false],
    [{ ok: true, kind: "evaluate" }, false],
    [{ ok: true, kind: "evaluate", value: 1, error: "e" }, false],
    [{ ok: false, kind: "tab" }, false],
  ])("%j is accepted: %p", (step, accepted) => {
    expect(stepResultSchema.safeParse(step).success).toBe(accepted)
  })
})

describe("replyText", () => {
  test("keeps a text within the budget", () => {
    expect(replyText("a".repeat(MAX_TEXT))).toBe("a".repeat(MAX_TEXT))
  })

  test("cuts at the budget with an ellipsis, without splitting a surrogate pair", () => {
    const cutText = replyText("😀".repeat(MAX_TEXT + 1))
    expect(Array.from(cutText)).toHaveLength(MAX_TEXT)
    expect(cutText.endsWith("…")).toBe(true)
    expect(cutText.slice(0, -1)).toBe("😀".repeat(MAX_TEXT - 1))
  })
})

describe("replyEntries", () => {
  test("keeps a short list whole", () => {
    expect(replyEntries([1, 2])).toEqual({ kept: [1, 2], left: 0 })
    expect(replyEntries([])).toEqual({ kept: [], left: 0 })
  })

  test("keeps the first entries and counts the rest", () => {
    const items = Array.from({ length: MAX_ENTRIES + 7 }, (_, i) => i)
    expect(replyEntries(items)).toEqual({ kept: items.slice(0, MAX_ENTRIES), left: 7 })
    expect(replyEntries(items.slice(0, MAX_ENTRIES)).left).toBe(0)
  })
})
