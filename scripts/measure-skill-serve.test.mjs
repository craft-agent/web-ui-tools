import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listen } from "./check-shared.mjs"
import { PREVIEW_PLACEHOLDER, workspaces } from "./measure-skill-serve.mjs"

const TOKEN = "0123abcd"

/** Sends a request with the headers given, and gives its status and body. */
const send = (port, path, headers = {}, method = "GET") =>
  new Promise((done, fail) => {
    const request = http.request({ host: "127.0.0.1", port, path, method, headers }, (response) => {
      const chunks = []
      response.on("data", (chunk) => chunks.push(chunk))
      response.on("end", () => done({ status: response.statusCode, body: Buffer.concat(chunks).toString() }))
    })
    request.on("error", fail)
    request.end()
  })

describe("workspaces", () => {
  let root
  let project
  let space
  let server
  let base
  let port

  const makeDirectory = (name) => {
    const directory = join(root, name)
    mkdirSync(directory)
    return directory
  }
  const ask = (name, directory, token = TOKEN) =>
    fetch(`${base}/${token}/${name}${directory === undefined ? "" : `?dir=${encodeURIComponent(directory)}`}`)

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "measure-skill-serve-"))
    project = join(root, "project")
    mkdirSync(join(project, "sub"), { recursive: true })
    writeFileSync(join(project, "README.md"), `see ${PREVIEW_PLACEHOLDER} and ${PREVIEW_PLACEHOLDER}\n`)
    writeFileSync(join(project, "index.html"), "<p>index</p>")
    writeFileSync(join(project, "sub", "a.txt"), "a")
  })

  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
  })

  beforeEach(async () => {
    space = workspaces(project, TOKEN)
    server = http.createServer(space.handler)
    port = await listen(server)
    base = `http://127.0.0.1:${port}`
  })

  afterEach(() => {
    space.close()
    server.closeAllConnections()
    server.close()
  })

  test("makes the directory the project and serves it", async () => {
    const directory = makeDirectory("good")
    const response = await ask("case-1", directory)
    const address = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(address).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
    expect(readFileSync(join(directory, "sub", "a.txt"), "utf8")).toBe("a")
    expect(readFileSync(join(directory, "README.md"), "utf8")).toBe(`see ${address} and ${address}\n`)
    expect(await (await fetch(`${address}index.html`)).text()).toBe("<p>index</p>")
    expect(space.made).toEqual([{ case: "case-1", directory, address }])
  })

  test("gives two directories two addresses, each serving its own directory as it is on disk", async () => {
    const one = makeDirectory("one")
    const two = makeDirectory("two")
    const first = await (await ask("one", one)).text()
    const second = await (await ask("two", two)).text()
    expect(first).not.toBe(second)
    writeFileSync(join(one, "index.html"), "<p>changed</p>")
    expect(await (await fetch(`${first}index.html`)).text()).toBe("<p>changed</p>")
    expect(await (await fetch(`${second}index.html`)).text()).toBe("<p>index</p>")
    expect(space.made.map((entry) => entry.case)).toEqual(["one", "two"])
  })

  test("copies and serves a project that has no README", async () => {
    const bare = join(root, "bare-project")
    mkdirSync(bare)
    writeFileSync(join(bare, "index.html"), "<p>bare</p>")
    const own = workspaces(bare, TOKEN)
    const own_server = http.createServer(own.handler)
    const own_port = await listen(own_server)
    try {
      const directory = makeDirectory("bare")
      const response = await fetch(`http://127.0.0.1:${own_port}/${TOKEN}/bare?dir=${encodeURIComponent(directory)}`)
      const address = await response.text()
      expect(response.status).toBe(200)
      expect(readdirSync(directory)).toEqual(["index.html"])
      expect(await (await fetch(`${address}index.html`)).text()).toBe("<p>bare</p>")
    } finally {
      own.close()
      own_server.closeAllConnections()
      own_server.close()
    }
  })

  test("refuses a method other than GET with 405", async () => {
    const directory = makeDirectory("post")
    const response = await fetch(`${base}/${TOKEN}/c?dir=${encodeURIComponent(directory)}`, { method: "POST" })
    expect(response.status).toBe(405)
    expect(await response.text()).not.toBe("")
    expect(readdirSync(directory)).toEqual([])
    expect(space.made).toEqual([])
  })

  test.each([
    ["a wrong token", `/ffff/c`],
    ["a path without a case", `/${TOKEN}`],
    ["a path with a trailing slash", `/${TOKEN}/c/`],
    ["a path with a deeper part", `/${TOKEN}/c/d`],
    ["a case that starts with a dot", `/${TOKEN}/.c`],
    ["a case with a forbidden character", `/${TOKEN}/c%20d`],
    ["the root", `/`],
  ])("refuses %s with 404", async (_what, path) => {
    const directory = makeDirectory("nf")
    try {
      const response = await fetch(`${base}${path}?dir=${encodeURIComponent(directory)}`)
      expect(response.status).toBe(404)
      expect(readdirSync(directory)).toEqual([])
      expect(space.made).toEqual([])
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  test.each([
    ["no dir", () => undefined],
    ["a relative dir", () => "relative/dir"],
    ["a dir that does not exist", () => join(root, "missing")],
    ["a dir that is a file", () => join(project, "index.html")],
  ])("refuses %s with 400", async (_what, directoryOf) => {
    const response = await ask("c", directoryOf())
    expect(response.status).toBe(400)
    expect(await response.text()).toBe("no such directory")
    expect(space.made).toEqual([])
  })

  test("refuses a directory that is not empty with 409 and leaves it as it was", async () => {
    const directory = makeDirectory("full")
    writeFileSync(join(directory, "mine.txt"), "mine")
    const response = await ask("c", directory)
    expect(response.status).toBe(409)
    expect(await response.text()).toBe("the directory is not empty")
    expect(readdirSync(directory)).toEqual(["mine.txt"])
    expect(readFileSync(join(directory, "mine.txt"), "utf8")).toBe("mine")
    expect(space.made).toEqual([])
  })

  test("refuses a request whose Host is not the address it arrived on with 403", async () => {
    const directory = makeDirectory("host")
    const path = `/${TOKEN}/c?dir=${encodeURIComponent(directory)}`
    for (const host of ["evil.example", `127.0.0.1:${port + 1}`, "127.0.0.1"]) {
      const answer = await send(port, path, { host })
      expect(answer.status).toBe(403)
    }
    expect(readdirSync(directory)).toEqual([])
    expect(space.made).toEqual([])
    expect((await send(port, path, { host: `127.0.0.1:${port}` })).status).toBe(200)
  })

  test("answers 500 with the first line of the error when the copy fails, and makes nothing", async () => {
    const own = workspaces(join(root, "no-such-project"), TOKEN)
    const own_server = http.createServer(own.handler)
    const own_port = await listen(own_server)
    try {
      const directory = makeDirectory("broken")
      const response = await fetch(`http://127.0.0.1:${own_port}/${TOKEN}/c?dir=${encodeURIComponent(directory)}`)
      expect(response.status).toBe(500)
      const text = await response.text()
      expect(text).not.toBe("")
      expect(text).not.toContain("\n")
      expect(own.made).toEqual([])
    } finally {
      own.close()
      own_server.closeAllConnections()
      own_server.close()
    }
  })

  describe("with a function for the project", () => {
    const withFunction = async (projectOf, run) => {
      const own = workspaces(projectOf, TOKEN)
      const own_server = http.createServer(own.handler)
      const own_port = await listen(own_server)
      try {
        await run(own, (name, directory) =>
          fetch(`http://127.0.0.1:${own_port}/${TOKEN}/${name}?dir=${encodeURIComponent(directory)}`),
        )
      } finally {
        own.close()
        own_server.closeAllConnections()
        own_server.close()
      }
    }

    test("copies the directories in order, the later over the earlier, and fills the README after", async () => {
      const first = makeDirectory("layer-first")
      const second = makeDirectory("layer-second")
      writeFileSync(join(first, "shared.txt"), "first")
      writeFileSync(join(first, "only-first.txt"), "only")
      writeFileSync(join(first, "README.md"), `at ${PREVIEW_PLACEHOLDER}\n`)
      writeFileSync(join(second, "shared.txt"), "second")
      await withFunction(
        (name) => (name === "layered" ? [first, second] : undefined),
        async (own, ask_own) => {
          const directory = makeDirectory("layered")
          const response = await ask_own("layered", directory)
          const address = await response.text()
          expect(response.status).toBe(200)
          expect(readFileSync(join(directory, "shared.txt"), "utf8")).toBe("second")
          expect(readFileSync(join(directory, "only-first.txt"), "utf8")).toBe("only")
          expect(readFileSync(join(directory, "README.md"), "utf8")).toBe(`at ${address}\n`)
          expect(own.made).toEqual([{ case: "layered", directory, address }])
        },
      )
    })

    test.each([
      ["nothing", () => undefined],
      ["an empty list", () => []],
    ])("answers %s as an unknown path with 404 and makes nothing", async (_what, projectOf) => {
      await withFunction(projectOf, async (own, ask_own) => {
        const directory = makeDirectory(`unknown-${_what.replaceAll(" ", "-")}`)
        const response = await ask_own("c", directory)
        expect(response.status).toBe(404)
        expect(await response.text()).toBe("not found")
        expect(readdirSync(directory)).toEqual([])
        expect(own.made).toEqual([])
      })
    })

    test("answers 500 and makes nothing when a listed directory does not exist", async () => {
      await withFunction(
        () => [project, join(root, "no-such-layer")],
        async (own, ask_own) => {
          const response = await ask_own("c", makeDirectory("missing-layer"))
          expect(response.status).toBe(500)
          expect(await response.text()).not.toBe("")
          expect(own.made).toEqual([])
        },
      )
    })
  })

  test("close stops the servers that were made", async () => {
    const address = await (await ask("c", makeDirectory("closing"))).text()
    expect((await fetch(`${address}index.html`)).status).toBe(200)
    space.close()
    let failed = false
    try {
      await fetch(`${address}index.html`)
    } catch {
      failed = true
    }
    expect(failed).toBe(true)
  })
})
