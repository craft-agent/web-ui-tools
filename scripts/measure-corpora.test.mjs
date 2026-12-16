import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { CORPORA, MARKER, corporaRoot, corpusDir, fetchCorpus, isFetched } from "./measure-corpora.mjs"

const REVISION = "93c033bb89cb0f41168008c8bea9660d74930db3"

describe("corporaRoot", () => {
  test("takes the flag first, as an absolute path", () => {
    expect(corporaRoot(["--corpus-dir", "here"], { XDG_CACHE_HOME: "/x" })).toBe(resolve("here"))
  })

  test("takes an absolute XDG_CACHE_HOME", () => {
    expect(corporaRoot([], { XDG_CACHE_HOME: "/x" })).toBe(join("/x", "web-ui-tools", "corpora"))
  })

  test("ignores a relative XDG_CACHE_HOME", () => {
    expect(corporaRoot([], { XDG_CACHE_HOME: "x" })).toBe(join(homedir(), ".cache", "web-ui-tools", "corpora"))
  })

  test("falls back to the home cache", () => {
    expect(corporaRoot([], {})).toBe(join(homedir(), ".cache", "web-ui-tools", "corpora"))
  })
})

test("corpusDir names the corpus and twelve characters of its revision", () => {
  expect(corpusDir("/r", "act")).toBe(join("/r", "act-93c033bb89cb"))
})

describe("isFetched", () => {
  let directory
  const corpus = { revision: REVISION }

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), "measure-corpora-"))
  })

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  test("is false for no directory", () => {
    expect(isFetched(join(directory, "none"), corpus)).toBe(false)
  })

  test("is false for a marker of another revision", () => {
    writeFileSync(join(directory, MARKER), JSON.stringify({ revision: "0".repeat(40) }))
    expect(isFetched(directory, corpus)).toBe(false)
  })

  test("is false for a marker that is not JSON", () => {
    writeFileSync(join(directory, MARKER), "{")
    expect(isFetched(directory, corpus)).toBe(false)
  })

  test("is true for the right marker", () => {
    writeFileSync(join(directory, MARKER), JSON.stringify({ revision: REVISION }))
    expect(isFetched(directory, corpus)).toBe(true)
  })
})

test("every corpus is pinned and has its source", () => {
  for (const corpus of Object.values(CORPORA)) {
    expect(corpus.revision).toMatch(/^[0-9a-f]{40}$/)
    expect(corpus.repository.startsWith("https://")).toBe(true)
    expect(corpus.paths.length).toBeGreaterThan(0)
    expect(corpus.licence).toBeTruthy()
  }
})

test("pngsuite is the test files of the image-png crate at its pinned revision, with its licence at that revision", () => {
  const { repository, revision, paths, licence } = CORPORA.pngsuite
  expect(repository).toBe("https://github.com/image-rs/image-png.git")
  expect(revision).toBe("6f79aaacd121e63c31290917a93052df807c29ac")
  expect(paths).toEqual(["tests/pngsuite"])
  expect(licence).toContain(`/blob/${revision}/tests/pngsuite/PngSuite.LICENSE`)
  expect(corpusDir("/r", "pngsuite")).toBe(join("/r", "pngsuite-6f79aaacd121"))
})

describe("fetchCorpus", () => {
  let work
  let source
  let revision

  const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim()

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), "measure-fetch-"))
    source = join(work, "source")
    for (const folder of ["keep", "skip"]) {
      mkdirSync(join(source, folder), { recursive: true })
      writeFileSync(join(source, folder, "file.txt"), folder)
    }
    git(source, "init", "-q")
    git(source, "config", "uploadpack.allowFilter", "true")
    git(source, "config", "uploadpack.allowAnySHA1InWant", "true")
    git(source, "add", ".")
    git(
      source,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.test",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      "c",
    )
    revision = git(source, "rev-parse", "HEAD")
  })

  afterAll(() => {
    rmSync(work, { recursive: true, force: true })
  })

  test("fetches only the paths, once", () => {
    const corpus = { repository: source, revision, paths: ["keep"], licence: "none" }
    const target = join(work, "target")
    expect(fetchCorpus("local", corpus, target)).toBe("fetched")
    expect(existsSync(join(target, "keep", "file.txt"))).toBe(true)
    expect(existsSync(join(target, MARKER))).toBe(true)
    expect(existsSync(join(target, "skip"))).toBe(false)
    expect(existsSync(join(target, ".git"))).toBe(false)
    expect(isFetched(target, corpus)).toBe(true)
    expect(fetchCorpus("local", corpus, target)).toBe("present")
  })

  test("throws for a revision that is not there and leaves nothing", () => {
    const corpus = { repository: source, revision: "0".repeat(40), paths: ["keep"], licence: "none" }
    const target = join(work, "missing")
    expect(() => fetchCorpus("local", corpus, target)).toThrow("local")
    expect(existsSync(target)).toBe(false)
    expect(existsSync(`${target}.partial`)).toBe(false)
  })
})
