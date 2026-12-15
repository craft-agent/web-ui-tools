import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listen } from "./check-shared.mjs"
import { filesHandler, pagesHandler, serveAll, serveFiles } from "./measure-serve.mjs"

describe("serveFiles", () => {
  let directory
  let server
  let base

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "measure-serve-"))
    const served = join(directory, "served")
    mkdirSync(join(served, "dir"), { recursive: true })
    writeFileSync(join(served, "page.HTML"), "<p>page</p>")
    writeFileSync(join(served, "data.xyz"), "data")
    writeFileSync(join(served, "dir", "index.html"), "<p>index</p>")
    // A file beside the served directory: a path that left the directory would find it.
    writeFileSync(join(directory, "secret.txt"), "secret")
    symlinkSync(join(directory, "secret.txt"), join(served, "link.txt"))
    server = serveFiles(served, { prefix: "/assets/" })
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => {
    server.close()
    rmSync(directory, { recursive: true, force: true })
  })

  test("serves a file under the prefix with its type and body", async () => {
    const response = await fetch(`${base}/assets/page.HTML`)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(response.headers.get("content-length")).toBe("11")
    expect(await response.text()).toBe("<p>page</p>")
  })

  test("serves the index of a directory", async () => {
    const response = await fetch(`${base}/assets/dir/`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe("<p>index</p>")
  })

  test("types an unknown extension as octet-stream", async () => {
    const response = await fetch(`${base}/assets/data.xyz`)
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
  })

  test.each([
    ["outside the prefix", "/page.HTML"],
    ["an encoded traversal", "/assets/%2e%2e/secret.txt"],
    ["a traversal with an encoded slash", "/assets/..%2fsecret.txt"],
    ["a link that leads out of the directory", "/assets/link.txt"],
    ["a path that cannot be decoded", "/assets/%zz"],
    ["a missing file", "/assets/none.html"],
    ["a directory without an index", "/assets/"],
  ])("answers 404 for %s", async (_what, path) => {
    const response = await fetch(`${base}${path}`)
    expect(response.status).toBe(404)
    expect(await response.text()).toBe("not here")
  })

  test("answers 405 to a method other than GET and HEAD", async () => {
    const response = await fetch(`${base}/assets/page.HTML`, { method: "POST" })
    expect(response.status).toBe(405)
  })
})

describe("filesHandler with change", () => {
  let directory
  let server
  let base
  const calls = []

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "measure-serve-change-"))
    writeFileSync(join(directory, "page.html"), "<p>é</p>")
    writeFileSync(join(directory, "style.css"), "p{}")
    const change = (url, type, body) => {
      calls.push([url, type, body])
      if (url.searchParams.has("gone")) return undefined
      return type.startsWith("text/html") && url.searchParams.has("add")
        ? Buffer.concat([body, Buffer.from("<b>é</b>")])
        : body
    }
    server = serveAll([filesHandler(directory, { prefix: "/files/", change })])
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => {
    server.close()
    rmSync(directory, { recursive: true, force: true })
  })

  test("sends what change gives, with the length of those bytes", async () => {
    const response = await fetch(`${base}/files/page.html?add=1`)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-length")).toBe(String(Buffer.byteLength("<p>é</p><b>é</b>")))
    expect(await response.text()).toBe("<p>é</p><b>é</b>")
  })

  test("calls change with the request's URL, the content type and the bytes of the file", async () => {
    calls.length = 0
    await fetch(`${base}/files/style.css?x=1`)
    expect(calls).toHaveLength(1)
    const [url, type, body] = calls[0]
    expect(url).toBeInstanceOf(URL)
    expect(url.pathname + url.search).toBe("/files/style.css?x=1")
    expect(type).toBe("text/css; charset=utf-8")
    expect(Buffer.from(body).toString()).toBe("p{}")
  })

  test("sends the file as it is when change gives its bytes back", async () => {
    expect(await (await fetch(`${base}/files/page.html`)).text()).toBe("<p>é</p>")
  })

  test("answers 404 when change gives nothing", async () => {
    const response = await fetch(`${base}/files/page.html?gone=1`)
    expect(response.status).toBe(404)
    expect(await response.text()).toBe("not here")
  })

  test("does not call change for a path that names no file, or for a method that is not answered", async () => {
    calls.length = 0
    expect((await fetch(`${base}/files/none.html`)).status).toBe(404)
    expect((await fetch(`${base}/files/page.html`, { method: "POST" })).status).toBe(405)
    expect(calls).toEqual([])
  })

  test("sends no body to a HEAD, with the changed length", async () => {
    const head = await fetch(`${base}/files/page.html?add=1`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(head.headers.get("content-length")).toBe(String(Buffer.byteLength("<p>é</p><b>é</b>")))
    expect(await head.text()).toBe("")
  })
})

describe("serveAll", () => {
  let directory
  let server
  let base

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "measure-serve-all-"))
    writeFileSync(join(directory, "file.txt"), "file")
    const pages = new Map([
      ["/made/one.html", "<p>one</p>"],
      ["/made/two%20x.html", "<p>never</p>"],
      ["/made/two x.html", "<p>two</p>"],
    ])
    const handlers = [filesHandler(directory, { prefix: "/files/" }), pagesHandler("/made/", pages)]
    server = serveAll(handlers)
    base = `http://127.0.0.1:${await listen(server)}`
  })

  afterAll(() => {
    server.close()
    rmSync(directory, { recursive: true, force: true })
  })

  test("asks each handler in turn, so that each answers under its own prefix", async () => {
    expect(await (await fetch(`${base}/files/file.txt`)).text()).toBe("file")
    const made = await fetch(`${base}/made/one.html`)
    expect(made.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(made.headers.get("content-length")).toBe("10")
    expect(await made.text()).toBe("<p>one</p>")
  })

  test("decodes the path of a generated page once", async () => {
    expect(await (await fetch(`${base}/made/two%20x.html`)).text()).toBe("<p>two</p>")
  })

  test("answers a path under a prefix that is no page or file with 404", async () => {
    for (const path of ["/made/none.html", "/made/", "/files/none.txt", "/made/%zz"]) {
      const response = await fetch(`${base}${path}`)
      expect(response.status).toBe(404)
      expect(await response.text()).toBe("not here")
    }
  })

  test("answers 404 when no handler takes the path", async () => {
    for (const path of ["/", "/made", "/other/one.html"]) {
      const response = await fetch(`${base}${path}`)
      expect(response.status).toBe(404)
      expect(await response.text()).toBe("not here")
    }
  })

  test("answers 405 under a prefix to a method other than GET and HEAD, and no body to a HEAD", async () => {
    expect((await fetch(`${base}/made/one.html`, { method: "POST" })).status).toBe(405)
    const head = await fetch(`${base}/made/one.html`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe("")
  })

  test("a handler leaves a request outside its prefix alone, without answering", () => {
    const answered = []
    const response = { setHeader: () => answered.push("header"), end: () => answered.push("end") }
    const request = { url: "/elsewhere/page.html", method: "GET" }
    expect(filesHandler(directory, { prefix: "/files/" })(request, response)).toBe(false)
    expect(pagesHandler("/made/", new Map())(request, response)).toBe(false)
    expect(answered).toEqual([])
  })
})
