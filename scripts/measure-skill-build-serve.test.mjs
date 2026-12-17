import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listen } from "./check-shared.mjs"
import { MAX_BODY_BYTES, RESULT_POLICY, buildsServer, compareServer } from "./measure-skill-build-serve.mjs"

const START = "1111111111111111"
const BUILD_A = "aaaaaaaaaaaaaaaa"
const BUILD_B = "bbbbbbbbbbbbbbbb"
const UNUSED = "cccccccccccccccc"
const SECRET = "the key must stay here"

const TRANSLATIONS = { ja: "作ってください。" }

const BLIND = {
  pairs: [
    {
      id: "p01",
      task: "school",
      kind: "make",
      language: "en",
      request: "Make it.",
      page: "index.html",
      start: START,
      a: BUILD_A,
      b: BUILD_B,
    },
    {
      id: "p02",
      task: "school",
      kind: "make",
      language: "en",
      request: "Make it.",
      page: "index.html",
      start: START,
      a: BUILD_B,
      b: BUILD_A,
    },
  ],
}
const KEY = {
  ids: {
    [START]: { task: "school", start: true },
    [BUILD_A]: { task: "school", arm: "full", index: 0 },
    [BUILD_B]: { task: "school", arm: "tools", index: 0 },
    [UNUSED]: { task: "school", arm: "full", index: 5 },
  },
  left: [],
}

/** Sends a request without normalizing its path, and gives the status, the headers and the body. */
const send = (port, path, { method = "GET", headers = {}, body } = {}) =>
  new Promise((done, fail) => {
    const request = http.request({ host: "127.0.0.1", port, path, method, headers }, (response) => {
      const chunks = []
      response.on("data", (chunk) => chunks.push(chunk))
      response.on("end", () =>
        done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }),
      )
    })
    request.on("error", fail)
    request.end(body)
  })

const post = (port, value, headers = { "content-type": "application/json" }) =>
  send(port, "/choice", { method: "POST", headers, body: typeof value === "string" ? value : JSON.stringify(value) })

describe("the servers of a comparison", () => {
  let root
  let dir
  let builds
  let compare
  let buildsPort
  let comparePort
  let bare
  let barePort
  const servers = []

  const choicesFile = () => join(dir, "choices.json")

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "measure-skill-build-serve-"))
    dir = join(root, "dir")
    const projects = join(root, "projects")
    mkdirSync(join(dir, "builds", "school", "full-1", "sub"), { recursive: true })
    mkdirSync(join(dir, "builds", "school", "tools-1"), { recursive: true })
    mkdirSync(join(dir, "builds", "school", "full-6"), { recursive: true })
    mkdirSync(join(projects, "start-school"), { recursive: true })
    writeFileSync(join(dir, "builds", "school", "full-1", "index.html"), "<p>full</p>")
    writeFileSync(join(dir, "builds", "school", "full-1", "sub", "index.html"), "<p>sub</p>")
    writeFileSync(join(dir, "builds", "school", "full-6", "index.html"), "<p>unused</p>")
    writeFileSync(join(dir, "builds", "school", "tools-1", "index.html"), "<p>tools</p>")
    writeFileSync(join(projects, "start-school", "index.html"), "<p>start</p>")
    writeFileSync(join(dir, "key.json"), SECRET)
    writeFileSync(
      join(dir, "sessions.json"),
      JSON.stringify({ tasks: [{ id: "school", project: "start-school" }], sessions: [] }),
    )
    writeFileSync(join(root, "outside.txt"), SECRET)
    symlinkSync(join(root, "outside.txt"), join(dir, "builds", "school", "full-1", "leak.txt"))
    symlinkSync(join(dir, "key.json"), join(dir, "builds", "school", "tools-1", "key.json"))
    writeFileSync(join(root, "page.html"), "<p>page</p>")

    builds = buildsServer({ dir, projects, blind: BLIND, key: KEY })
    buildsPort = await listen(builds)
    compare = compareServer({
      dir,
      pageFile: join(root, "page.html"),
      blind: BLIND,
      buildsOrigin: `http://127.0.0.1:${buildsPort}`,
      translations: { school: TRANSLATIONS },
    })
    bare = compareServer({
      dir,
      pageFile: join(root, "page.html"),
      blind: BLIND,
      buildsOrigin: `http://127.0.0.1:${buildsPort}`,
    })
    barePort = await listen(bare)
    comparePort = await listen(compare)
    servers.push(builds, compare, bare)
  })

  afterAll(() => {
    for (const server of servers) {
      server.closeAllConnections()
      server.close()
    }
    rmSync(root, { recursive: true, force: true })
  })

  describe("buildsServer", () => {
    test("serves a build's file, a directory's index and a start's file", async () => {
      expect((await send(buildsPort, `/b/${BUILD_A}/index.html`)).body).toBe("<p>full</p>")
      expect((await send(buildsPort, `/b/${BUILD_A}/`)).body).toBe("<p>full</p>")
      expect((await send(buildsPort, `/b/${BUILD_A}/sub/`)).body).toBe("<p>sub</p>")
      expect((await send(buildsPort, `/b/${BUILD_B}/index.html`)).body).toBe("<p>tools</p>")
      expect((await send(buildsPort, `/b/${START}/index.html`)).body).toBe("<p>start</p>")
    })

    test("does not serve an unknown id, one that the pairs do not use, or a path outside /b/", async () => {
      for (const path of [
        "/b/dddddddddddddddd/index.html",
        `/b/${UNUSED}/index.html`,
        "/",
        "/index.html",
        "/b/",
        "/b",
      ]) {
        expect((await send(buildsPort, path)).status).toBe(404)
      }
    })

    test("does not serve a path that leaves the directory, or a link that does", async () => {
      const paths = [
        `/b/${BUILD_A}/../../../../key.json`,
        `/b/${BUILD_A}/..%2f..%2f..%2f..%2fkey.json`,
        `/b/${BUILD_A}/%2e%2e/%2e%2e/%2e%2e/%2e%2e/key.json`,
        `/b/${BUILD_A}/leak.txt`,
        `/b/${BUILD_B}/key.json`,
        `/b/${START}/../key.json`,
        `/b/${BUILD_A}/..\\..\\key.json`,
      ]
      for (const path of paths) {
        const answer = await send(buildsPort, path)
        expect(answer.status).toBe(404)
        expect(answer.body).not.toContain(SECRET)
      }
    })

    test("sets the headers on every answer and never names the directory", async () => {
      for (const path of [`/b/${BUILD_A}/index.html`, `/b/${BUILD_A}/nothing`, "/other"]) {
        const { headers } = await send(buildsPort, path)
        expect(headers["cache-control"]).toBe("no-store")
        expect(headers["content-security-policy"]).toBe(RESULT_POLICY)
        expect(headers.location).toBeUndefined()
      }
      expect(RESULT_POLICY).toBe("default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:")
      const { headers } = await send(buildsPort, `/b/${BUILD_A}/index.html`)
      expect(JSON.stringify(headers)).not.toContain("full-1")
    })

    test("does not give a file by a method that is not GET or HEAD", async () => {
      expect((await send(buildsPort, `/b/${BUILD_A}/index.html`, { method: "POST" })).status).toBe(405)
    })
  })

  describe("compareServer", () => {
    test("gives the page, the pairs with the origin, and no choices at first", async () => {
      const page = await send(comparePort, "/")
      expect(page.status).toBe(200)
      expect(page.headers["content-type"]).toContain("text/html")
      expect(page.body).toBe("<p>page</p>")
      const blind = JSON.parse((await send(comparePort, "/blind.json")).body)
      const pairs = BLIND.pairs.map((pair) => ({ ...pair, translations: TRANSLATIONS }))
      expect(blind).toEqual({ pairs, origin: `http://127.0.0.1:${buildsPort}` })
      expect(JSON.parse((await send(comparePort, "/choices.json")).body)).toEqual({})
      expect(existsSync(choicesFile())).toBe(false)
    })

    test("gives each pair an empty translations when no translation is given for its task", async () => {
      const blind = JSON.parse((await send(barePort, "/blind.json")).body)
      expect(blind.pairs.map((pair) => pair.translations)).toEqual([{}, {}])
      expect(BLIND.pairs[0].translations).toBeUndefined()
    })

    test("saves a choice, reads it back and replaces it by a second one", async () => {
      const first = await post(comparePort, { pair: "p01", choice: "a", note: "better" })
      expect(first.status).toBe(200)
      const saved = JSON.parse(readFileSync(choicesFile(), "utf8"))
      expect(saved.p01).toMatchObject({ choice: "a", note: "better" })
      expect(new Date(saved.p01.at).toISOString()).toBe(saved.p01.at)
      expect(JSON.parse(first.body)).toEqual(saved)
      expect(JSON.parse((await send(comparePort, "/choices.json")).body)).toEqual(saved)

      const second = await post(comparePort, { pair: "p01", choice: "none", note: "" })
      expect(second.status).toBe(200)
      const replaced = JSON.parse(readFileSync(choicesFile(), "utf8"))
      expect(replaced.p01).toMatchObject({ choice: "none", note: "" })
      expect(Object.keys(replaced)).toEqual(["p01"])

      await post(comparePort, { pair: "p02", choice: "b", note: "x" })
      expect(Object.keys(JSON.parse(readFileSync(choicesFile(), "utf8"))).sort()).toEqual(["p01", "p02"])
      expect(existsSync(`${choicesFile()}.tmp`)).toBe(false)
    })

    test("refuses what is not a choice and leaves the file as it was", async () => {
      const before = readFileSync(choicesFile(), "utf8")
      const refused = [
        [await post(comparePort, { pair: "p99", choice: "a", note: "" }), 400],
        [await post(comparePort, { pair: "p01", choice: "c", note: "" }), 400],
        [await post(comparePort, { pair: "p01", choice: "a", note: 5 }), 400],
        [await post(comparePort, "not json"), 400],
        [await post(comparePort, "[]"), 400],
        [await post(comparePort, { pair: "p01", choice: "a", note: "" }, { "content-type": "text/plain" }), 415],
        [await post(comparePort, { pair: "p01", choice: "a", note: "" }, {}), 415],
        [await post(comparePort, { pair: "p01", choice: "a", note: "x".repeat(MAX_BODY_BYTES) }), 413],
      ]
      for (const [answer, status] of refused) expect(answer.status).toBe(status)
      expect(readFileSync(choicesFile(), "utf8")).toBe(before)
    })

    test("answers 405 to the wrong method and 404 to any other path", async () => {
      expect((await send(comparePort, "/choice")).status).toBe(405)
      expect((await send(comparePort, "/blind.json", { method: "POST" })).status).toBe(405)
      for (const path of [
        "/key.json",
        "/sessions.json",
        "/builds/school/full-1/index.html",
        "/../key.json",
        "/%2e%2e/key.json",
        "/b/x/",
        "/choices.json/",
      ]) {
        expect((await send(comparePort, path)).status).toBe(404)
      }
    })
  })

  test("serves key.json from neither server, under any path", async () => {
    const paths = [
      "/key.json",
      "//key.json",
      "/./key.json",
      "/%6bey.json",
      "/b/../key.json",
      `/b/${BUILD_A}/../../../../key.json`,
      `/b/${BUILD_A}/%2e%2e/%2e%2e/%2e%2e/%2e%2e/key.json`,
      `/b/${BUILD_B}/key.json`,
      "/choices.json/../key.json",
      "/key.json?x=/",
    ]
    for (const port of [buildsPort, comparePort]) {
      for (const path of paths) {
        const answer = await send(port, path)
        expect(answer.body).not.toContain(SECRET)
      }
    }
  })
})
