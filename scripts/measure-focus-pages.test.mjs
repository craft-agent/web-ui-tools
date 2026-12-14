import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { listen } from "./check-shared.mjs"
import { handlerOf, listPages, urlOf } from "./measure-focus-pages.mjs"
import { serveAll } from "./measure-serve.mjs"

let root

/** Writes files, each with its text, under the temporary root. */
function make(directory, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, directory, path)), { recursive: true })
    writeFileSync(join(root, directory, path), text)
  }
  return join(root, directory)
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "measure-focus-pages-"))
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe("listPages", () => {
  test("act: the test cases of the focus rule only, sorted, each with what it expects", () => {
    const entry = (ruleId, name, expected) => ({ ruleId, relativePath: `testcases/${ruleId}/${name}.html`, expected })
    const testcases = [
      entry("oj04fd", "b", "failed"),
      entry("other1", "a", "passed"),
      entry("oj04fd", "a", "passed"),
      entry("oj04fd", "c", "inapplicable"),
    ]
    const directory = make("act", { "testcases.json": JSON.stringify({ testcases }) })
    const prefix = "/WAI/content-assets/wcag-act-rules/testcases/oj04fd/"
    expect(listPages("act", directory)).toEqual([
      { kind: "act", page: `${prefix}a.html`, expects: "passed" },
      { kind: "act", page: `${prefix}b.html`, expects: "failed" },
      { kind: "act", page: `${prefix}c.html`, expects: "inapplicable" },
    ])
  })

  test("cases: every case as a page under its prefix with the labels of its stops", () => {
    const cases = [
      { name: "zeta", stops: [{ id: "a", shows: true, why: "x" }] },
      { name: "alpha", stops: [] },
    ]
    expect(listPages("cases", { cases })).toEqual([
      { kind: "cases", page: "/cases/focus/alpha.html", labels: [] },
      { kind: "cases", page: "/cases/focus/zeta.html", labels: [{ id: "a", shows: true }] },
    ])
  })

  test("bootstrap3: the index of every example that has one", () => {
    const directory = make("bootstrap3", {
      "docs/examples/navbar/index.html": "",
      "docs/examples/blog/index.html": "",
      "docs/examples/blog/blog.css": "",
      "docs/examples/screenshots/one.png": "",
      "docs/index.html": "",
    })
    expect(listPages("bootstrap3", directory).map((one) => one.page)).toEqual([
      "/corpus/bootstrap3/docs/examples/blog/index.html",
      "/corpus/bootstrap3/docs/examples/navbar/index.html",
    ])
  })

  test("mdn: every .html file at any depth, and no other file", () => {
    const directory = make("mdn", {
      "accessibility/a.html": "",
      "html/forms/deep/b.html": "",
      "html/forms/deep/b.css": "",
      "top.html": "",
      "Upper/Z.html": "",
      "note.htm": "",
    })
    expect(listPages("mdn", directory).map((one) => one.page)).toEqual([
      "/corpus/mdn/Upper/Z.html",
      "/corpus/mdn/accessibility/a.html",
      "/corpus/mdn/html/forms/deep/b.html",
      "/corpus/mdn/top.html",
    ])
  })

  test("govuk: the .html files directly in tests and example-pages, two expecting failed", () => {
    const directory = make("govuk", {
      "tests/colour-and-contrast-focus-not-visible.html": "",
      "tests/keyboard-access-keyboard-focus-is-not-indicated-visually.html": "",
      "tests/buttons-empty-button.html": "",
      "tests/sub/nested.html": "",
      "example-pages/demo.html": "",
      "assets/page.html": "",
      "index.html": "",
    })
    expect(listPages("govuk", directory)).toEqual([
      { kind: "govuk", page: "/corpus/govuk/example-pages/demo.html" },
      { kind: "govuk", page: "/corpus/govuk/tests/buttons-empty-button.html" },
      { kind: "govuk", page: "/corpus/govuk/tests/colour-and-contrast-focus-not-visible.html", expects: "failed" },
      {
        kind: "govuk",
        page: "/corpus/govuk/tests/keyboard-access-keyboard-focus-is-not-indicated-visually.html",
        expects: "failed",
      },
    ])
  })

  test("gives no page for a directory that is not there, and throws for an unknown kind", () => {
    expect(listPages("govuk", join(root, "nowhere"))).toEqual([])
    expect(listPages("bootstrap3", join(root, "nowhere"))).toEqual([])
    expect(() => listPages("nosuch", root)).toThrow("not a kind of page")
  })
})

describe("urlOf", () => {
  test("encodes each part of the path and keeps the slashes", () => {
    expect(urlOf("http://localhost:1", "/a b/c#d/e?.html")).toBe("http://localhost:1/a%20b/c%23d/e%3F.html")
  })
})

describe("handlerOf", () => {
  let server
  let base

  beforeAll(async () => {
    const directory = make("served", { "tests/a b.html": "<p>file</p>" })
    const cases = [{ name: "made" }]
    const pageOf = (one) => `<p>${one.name}</p>`
    server = serveAll([handlerOf("govuk", directory), handlerOf("cases", { cases, pageOf })])
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => server.close())

  test("serves files under the kind's prefix and generated pages under the cases' prefix", async () => {
    expect(await (await fetch(`${base}${urlOf("", "/corpus/govuk/tests/a b.html")}`)).text()).toBe("<p>file</p>")
    expect(await (await fetch(`${base}/cases/focus/made.html`)).text()).toBe("<p>made</p>")
  })

  test("does not serve a path under another prefix", async () => {
    expect((await fetch(`${base}/corpus/mdn/tests/a%20b.html`)).status).toBe(404)
    expect((await fetch(`${base}/cases/focus/other.html`)).status).toBe(404)
  })
})
