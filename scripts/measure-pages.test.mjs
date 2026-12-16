import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { listen } from "./check-shared.mjs"
import { corpusHandler, listCorpusPages, urlOf } from "./measure-pages.mjs"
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
  root = mkdtempSync(join(tmpdir(), "measure-pages-"))
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe("listCorpusPages", () => {
  test("bootstrap3: the index of every example that has one", () => {
    const directory = make("bootstrap3", {
      "docs/examples/navbar/index.html": "",
      "docs/examples/blog/index.html": "",
      "docs/examples/blog/blog.css": "",
      "docs/examples/screenshots/one.png": "",
      "docs/index.html": "",
    })
    expect(listCorpusPages("bootstrap3", directory)).toEqual([
      { kind: "bootstrap3", page: "/corpus/bootstrap3/docs/examples/blog/index.html" },
      { kind: "bootstrap3", page: "/corpus/bootstrap3/docs/examples/navbar/index.html" },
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
    expect(listCorpusPages("mdn", directory).map((one) => one.page)).toEqual([
      "/corpus/mdn/Upper/Z.html",
      "/corpus/mdn/accessibility/a.html",
      "/corpus/mdn/html/forms/deep/b.html",
      "/corpus/mdn/top.html",
    ])
  })

  test("govuk: the .html files directly in tests and example-pages", () => {
    const directory = make("govuk", {
      "tests/zeta.html": "",
      "tests/alpha.html": "",
      "tests/sub/nested.html": "",
      "example-pages/demo.html": "",
      "assets/page.html": "",
      "index.html": "",
    })
    expect(listCorpusPages("govuk", directory)).toEqual([
      { kind: "govuk", page: "/corpus/govuk/example-pages/demo.html" },
      { kind: "govuk", page: "/corpus/govuk/tests/alpha.html" },
      { kind: "govuk", page: "/corpus/govuk/tests/zeta.html" },
    ])
  })

  test("gives no page for a directory that is not there, and throws for an unknown kind", () => {
    expect(listCorpusPages("govuk", join(root, "nowhere"))).toEqual([])
    expect(listCorpusPages("bootstrap3", join(root, "nowhere"))).toEqual([])
    expect(() => listCorpusPages("nosuch", root)).toThrow("not a kind of page")
  })
})

describe("urlOf", () => {
  test("encodes each part of the path and keeps the slashes", () => {
    expect(urlOf("http://localhost:1", "/a b/c#d/e?.html")).toBe("http://localhost:1/a%20b/c%23d/e%3F.html")
  })
})

describe("corpusHandler", () => {
  let server
  let base

  beforeAll(async () => {
    const directory = make("served", { "tests/a b.html": "<p>file</p>" })
    server = serveAll([corpusHandler("govuk", directory)])
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => server.close())

  test("serves the files of the directory under the kind's prefix", async () => {
    expect(await (await fetch(`${base}${urlOf("", "/corpus/govuk/tests/a b.html")}`)).text()).toBe("<p>file</p>")
  })

  test("does not serve a path under another prefix", async () => {
    expect((await fetch(`${base}/corpus/mdn/tests/a%20b.html`)).status).toBe(404)
  })

  test("hands each file to the change it is given", async () => {
    const directory = make("changed", { "tests/page.html": "<p>file</p>" })
    const changed = serveAll([
      corpusHandler("govuk", directory, { change: (_url, _type, body) => Buffer.from(`${body}!`) }),
    ])
    try {
      const origin = `http://127.0.0.1:${await listen(changed)}`
      expect(await (await fetch(`${origin}/corpus/govuk/tests/page.html`)).text()).toBe("<p>file</p>!")
    } finally {
      changed.close()
    }
  })
})
