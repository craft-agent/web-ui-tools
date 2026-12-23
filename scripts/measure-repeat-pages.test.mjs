import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { listen } from "./check-shared.mjs"
import { FADE_CASES, pageOf as fadePageOf } from "./fixtures/measure/fade/index.mjs"
import { groupByViewports, handlerOf, listPages, nameAll, viewportsOf } from "./measure-repeat-pages.mjs"
import { serveAll } from "./measure-serve.mjs"

let root

/** Writes files, each with its text, under a directory of the temporary root. */
function make(directory, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, directory, path)), { recursive: true })
    writeFileSync(join(root, directory, path), text)
  }
  return join(root, directory)
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "measure-repeat-pages-"))
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe("listPages", () => {
  test("act: every test case that is an .html page, once, sorted, whatever its rule", () => {
    const entry = (ruleId, relativePath) => ({ ruleId, relativePath })
    const testcases = [
      entry("b", "testcases/b/z.html"),
      entry("a", "testcases/a/y.html"),
      entry("a", "testcases/a/note.json"),
      entry("c", "testcases/a/y.html"),
      entry("a", "testcases/a/x.svg"),
      entry("a", "testcases/a/x.html"),
    ]
    const directory = make("act", { "testcases.json": JSON.stringify({ testcases }) })
    const prefix = "/WAI/content-assets/wcag-act-rules/testcases/"
    expect(listPages("act", directory)).toEqual([
      { kind: "act", page: `${prefix}a/x.html` },
      { kind: "act", page: `${prefix}a/y.html` },
      { kind: "act", page: `${prefix}b/z.html` },
    ])
  })

  test("focus and overflow: every written case under its own prefix, sorted", () => {
    const cases = [{ name: "zeta" }, { name: "alpha" }]
    expect(listPages("focus", { cases })).toEqual([
      { kind: "focus", page: "/cases/focus/alpha.html" },
      { kind: "focus", page: "/cases/focus/zeta.html" },
    ])
    expect(listPages("overflow", { cases })).toEqual([
      { kind: "overflow", page: "/cases/overflow/alpha.html" },
      { kind: "overflow", page: "/cases/overflow/zeta.html" },
    ])
  })

  test("bootstrap3, mdn and govuk: the pages the focus measurement lists, with no expectation", () => {
    const bootstrap3 = make("bootstrap3", { "docs/examples/navbar/index.html": "" })
    const govuk = make("govuk", { "tests/colour-and-contrast-focus-not-visible.html": "", "tests/a.html": "" })
    expect(listPages("bootstrap3", bootstrap3)).toEqual([
      { kind: "bootstrap3", page: "/corpus/bootstrap3/docs/examples/navbar/index.html" },
    ])
    expect(listPages("govuk", govuk)).toEqual([
      { kind: "govuk", page: "/corpus/govuk/tests/a.html" },
      { kind: "govuk", page: "/corpus/govuk/tests/colour-and-contrast-focus-not-visible.html" },
    ])
  })

  test("throws for a kind that is not one, the focus measurement's cases among them", () => {
    expect(() => listPages("nosuch", root)).toThrow("not a kind of page")
    expect(() => listPages("cases", { cases: [] })).toThrow("not a kind of page")
  })
})

describe("viewports and groups", () => {
  test("act is read at the desktop viewport only, the others at both", () => {
    expect(viewportsOf("act")).toEqual(["1440x900"])
    expect(viewportsOf("focus")).toEqual(["1440x900", "375x812-touch"])
  })

  test("pages are grouped by their set of viewports, in the order the sets are first met", () => {
    const pages = [{ kind: "focus" }, { kind: "act" }, { kind: "mdn" }, { kind: "act" }]
    expect(groupByViewports(pages).map((group) => [group.viewports.length, group.pages.length])).toEqual([
      [2, 2],
      [1, 2],
    ])
  })
})

describe("nameAll", () => {
  test("names the pages p<index> over the whole list and gives each its address", () => {
    const pages = nameAll(
      [
        { kind: "focus", page: "/a b.html" },
        { kind: "act", page: "/c.html" },
      ],
      "http://localhost:1",
    )
    expect(pages).toEqual([
      { kind: "focus", page: "/a b.html", url: "http://localhost:1/a%20b.html", name: "p0" },
      { kind: "act", page: "/c.html", url: "http://localhost:1/c.html", name: "p1" },
    ])
  })
})

describe("handlerOf", () => {
  let server
  let base

  beforeAll(async () => {
    const cases = [{ name: "made" }]
    const pageOf = (one) => `<p>${one.name}</p>`
    server = serveAll([
      handlerOf("focus", { cases, pageOf }),
      handlerOf("overflow", { cases, pageOf }),
      handlerOf("fade", { cases: FADE_CASES, pageOf: fadePageOf }),
    ])
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => server.close())

  test("serves the written cases of each kind under that kind's prefix", async () => {
    expect(await (await fetch(`${base}/cases/focus/made.html`)).text()).toBe("<p>made</p>")
    expect(await (await fetch(`${base}/cases/overflow/made.html`)).text()).toBe("<p>made</p>")
  })

  test("serves the fade fixture's page, listed under its prefix and read at both viewports", async () => {
    expect(listPages("fade", { cases: FADE_CASES })).toEqual([{ kind: "fade", page: "/cases/fade/fade-in.html" }])
    expect(viewportsOf("fade")).toEqual(["1440x900", "375x812-touch"])
    expect(await (await fetch(`${base}/cases/fade/fade-in.html`)).text()).toBe(fadePageOf(FADE_CASES[0]))
  })

  test("does not serve a case that is not there", async () => {
    expect((await fetch(`${base}/cases/overflow/other.html`)).status).toBe(404)
    expect((await fetch(`${base}/cases/fade/other.html`)).status).toBe(404)
  })
})
