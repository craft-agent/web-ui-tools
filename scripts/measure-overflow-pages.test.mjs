import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listen } from "./check-shared.mjs"
import { CAUSE_NAMES, PLACES, changeCause, queryOf } from "./measure-overflow-causes.mjs"
import { CASES_PREFIX, KINDS, causeLoads, handlerOf, listPages, loadsOf } from "./measure-overflow-pages.mjs"
import { serveAll } from "./measure-serve.mjs"

const WINDOW = "1440x900"
const TOUCH = "375x812-touch"

describe("listPages", () => {
  const cases = [
    { name: "zeta", desktop: "fits", phone: "scrolls", cause: "wide", why: "x" },
    { name: "alpha", desktop: "fits", phone: "fits", cause: null, why: "y" },
  ]

  test("cases: every written case as a page under its prefix, sorted, with its labels", () => {
    expect(listPages("cases", { cases })).toEqual([
      {
        kind: "cases",
        page: `${CASES_PREFIX}alpha.html`,
        labels: { desktop: "fits", phone: "fits", cause: null, why: "y" },
      },
      {
        kind: "cases",
        page: `${CASES_PREFIX}zeta.html`,
        labels: { desktop: "fits", phone: "scrolls", cause: "wide", why: "x" },
      },
    ])
  })

  test("a corpus kind lists the pages of its directory, and an unknown kind is refused", () => {
    expect(listPages("govuk", join(tmpdir(), "measure-overflow-nowhere"))).toEqual([])
    expect(() => listPages("act", tmpdir())).toThrow("not a kind of page")
  })

  test("the kinds are the written cases and the three corpora", () => {
    expect(KINDS).toEqual(["cases", "bootstrap3", "mdn", "govuk"])
  })
})

describe("handlerOf", () => {
  let root
  let server
  let base

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "measure-overflow-pages-"))
    mkdirSync(join(root, "tests"), { recursive: true })
    writeFileSync(join(root, "tests", "a.html"), "<p>file</p>")
    const cases = [{ name: "made" }]
    server = serveAll([
      handlerOf("govuk", root, { change: changeCause }),
      handlerOf("cases", { cases, pageOf: (one) => `<p>${one.name}</p>` }),
    ])
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => {
    server.close()
    rmSync(root, { recursive: true, force: true })
  })

  test("serves the written cases under their prefix and the corpus under its own", async () => {
    expect(await (await fetch(`${base}${CASES_PREFIX}made.html`)).text()).toBe("<p>made</p>")
    expect(await (await fetch(`${base}/corpus/govuk/tests/a.html`)).text()).toBe("<p>file</p>")
  })

  test("adds a cause to a page of a corpus that asks for one, and answers 404 for an unknown one", async () => {
    const asked = await (
      await fetch(`${base}/corpus/govuk/tests/a.html${queryOf({ cause: "block", at: "top" })}`)
    ).text()
    expect(asked.startsWith("<p>file</p><script>")).toBe(true)
    expect((await fetch(`${base}/corpus/govuk/tests/a.html?cause=nosuch&at=top`)).status).toBe(404)
  })
})

describe("loadsOf", () => {
  test("gives each page at every viewport, a page's loads together, with what the page carries", () => {
    const pages = [
      { kind: "mdn", page: "/a.html" },
      { kind: "cases", page: "/b.html", labels: { desktop: "fits" } },
    ]
    expect(loadsOf(pages, [WINDOW, TOUCH])).toEqual([
      { kind: "mdn", page: "/a.html", viewport: WINDOW },
      { kind: "mdn", page: "/a.html", viewport: TOUCH },
      { kind: "cases", page: "/b.html", labels: { desktop: "fits" }, viewport: WINDOW },
      { kind: "cases", page: "/b.html", labels: { desktop: "fits" }, viewport: TOUCH },
    ])
  })
})

describe("causeLoads", () => {
  const record = (extra) => ({
    kind: "mdn",
    page: "/p.html",
    viewport: TOUCH,
    oracle: { ran: true, class: "fits", shrunk: false },
    check: { ran: true, findings: [] },
    ...extra,
  })

  test("a real page that fits at the touch viewport, on both sides and not shrunk, gets every cause at both places", () => {
    const loads = causeLoads([record()], CAUSE_NAMES)
    expect(loads).toHaveLength(CAUSE_NAMES.length * PLACES.length)
    expect(loads[0]).toEqual({
      kind: "mdn",
      page: "/p.html",
      viewport: TOUCH,
      added: { cause: "block", at: "top" },
      already: 0,
    })
    expect(loads.slice(0, 2).map((one) => one.added)).toEqual([
      { cause: "block", at: "top" },
      { cause: "block", at: "deep" },
    ])
    expect(loads.at(-1).added).toEqual({ cause: "row", at: "deep" })
  })

  test("only the causes asked for, and none for none", () => {
    expect(causeLoads([record()], ["word"]).map((one) => one.added)).toEqual([
      { cause: "word", at: "top" },
      { cause: "word", at: "deep" },
    ])
    expect(causeLoads([record()], [])).toEqual([])
  })

  test.each([
    ["at the window", { viewport: WINDOW }],
    ["a written case", { kind: "cases" }],
    ["a load the oracle did not run", { oracle: { ran: false, why: "x" } }],
    ["a load the check did not run", { check: { ran: false, why: "x", findings: [] } }],
    ["a page that scrolls", { oracle: { ran: true, class: "scrolls", shrunk: false } }],
    ["a page that is cut off", { oracle: { ran: true, class: "cut", shrunk: false } }],
    ["a page that is shown shrunk", { oracle: { ran: true, class: "fits", shrunk: true } }],
  ])("a page gets none for %s", (_what, extra) => {
    expect(causeLoads([record(extra)], CAUSE_NAMES)).toEqual([])
  })

  test("keeps how many findings of the overflow check, of either rule, the plain load had", () => {
    const findings = [
      { rule: "horizontal_overflow", selector: "a", excerpt: "" },
      { rule: "layout_wider_than_viewport", selector: null, excerpt: "" },
      { rule: "horizontal_overflow", selector: "b", excerpt: "" },
    ]
    const loads = causeLoads([record({ check: { ran: true, findings } })], ["block"])
    expect(loads.map((one) => one.already)).toEqual([3, 3])
  })

  test("keeps the order of the records, a page's loads together", () => {
    const loads = causeLoads([record({ page: "/a.html" }), record({ page: "/b.html" })], ["block", "row"])
    expect(loads.map((one) => `${one.page} ${one.added.cause} ${one.added.at}`)).toEqual([
      "/a.html block top",
      "/a.html block deep",
      "/a.html row top",
      "/a.html row deep",
      "/b.html block top",
      "/b.html block deep",
      "/b.html row top",
      "/b.html row deep",
    ])
  })
})
