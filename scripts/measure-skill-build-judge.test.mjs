import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  basisOf,
  caseId,
  choiceOf,
  JUDGE_DIR,
  ORDERS,
  prepareCases,
  promptOf,
  sideOf,
} from "./measure-skill-build-judge.mjs"

const TASKS = [
  { id: "school", kind: "redesign", project: "school", page: "index.html", request: "Make it calmer." },
  { id: "hero", kind: "motion", project: "hero", page: "index.html", request: "Make the hero move." },
]
const KEY = {
  ids: {
    s0: { task: "school", start: true },
    s1: { task: "school", arm: "full", index: 0 },
    s2: { task: "school", arm: "tools", index: 0 },
    h0: { task: "hero", start: true },
    h1: { task: "hero", arm: "full", index: 0 },
    h2: { task: "hero", arm: "tools", index: 0 },
  },
  left: [],
}
const BLIND = {
  pairs: [
    {
      id: "p01",
      task: "school",
      kind: "redesign",
      request: "Make it calmer.",
      page: "index.html",
      start: "s0",
      a: "s2",
      b: "s1",
    },
    {
      id: "p02",
      task: "hero",
      kind: "motion",
      request: "Make the hero move.",
      page: "index.html",
      start: "h0",
      a: "h1",
      b: "h2",
    },
  ],
}
/** The words that would tell a judge which arm made a version. */
const LEAKS = ["full", "tools", "builds", ...Object.keys(KEY.ids).filter((id) => id.length > 2)]

let dir
let projects

/** Writes files, given as `{ name: content }`, under `root`. */
const write = (root, files) => {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), content)
  }
}

/** Every file name under `root`, relative, in order; links are listed and never followed. */
const listing = (root, at = "") =>
  readdirSync(join(root, at), { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? listing(root, join(at, entry.name)) : [join(at, entry.name)]))
    .sort()

/** A stand-in for the pictures: one small file per view, named by the directory it was made from. */
const shots = async (directory, _page, out) => {
  if (directory.endsWith("broken")) return { notRun: "the page did not load" }
  writeFileSync(join(out, "window-1.png"), `picture of ${readFileSync(join(directory, "index.html"), "utf8")}`)
  return { files: ["window-1.png"], cut: false }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "judge-test-"))
  projects = join(dir, "projects")
  for (const task of ["school", "hero"]) write(join(projects, task), { "index.html": `start ${task}` })
  for (const task of ["school", "hero"]) {
    for (const arm of ["full", "tools"]) {
      const build = join(dir, "builds", task, `${arm}-1`)
      write(build, {
        "index.html": `${task} ${arm}`,
        "style.css": "body{}",
        "notes.md": "the arm is here",
        "js/a.js": "1",
        "js/b.png": "x",
        "assets/logo.svg": "<svg/>",
      })
      symlinkSync(dir, join(build, "outside"))
    }
  }
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("basisOf, promptOf, caseId", () => {
  test("a motion task is judged on its source and any other on pictures", () => {
    expect(basisOf("motion")).toBe("source")
    expect(basisOf("redesign")).toBe("pictures")
    expect(basisOf("direction")).toBe("pictures")
  })

  test("a message for each basis, and none for another", () => {
    expect(promptOf("pictures")).toContain("`window-1.png`")
    expect(promptOf("source")).toContain("which you cannot watch here")
    expect(() => promptOf("x")).toThrow()
  })

  test("no message names an arm", () => {
    for (const basis of ["pictures", "source"]) for (const word of LEAKS) expect(promptOf(basis)).not.toContain(word)
  })

  test("a case id joins the pair and the order", () => {
    expect(caseId("p01", "ba")).toBe("p01-ba")
  })
})

describe("prepareCases", () => {
  const prepare = (more = {}) => prepareCases({ dir, projects, tasks: TASKS, blind: BLIND, key: KEY, shots, ...more })

  test("makes a directory for each pair and order", async () => {
    const { cases, left } = await prepare()
    expect(left).toEqual([])
    expect(cases.map((one) => one.id)).toEqual(["p01-ab", "p01-ba", "p02-ab", "p02-ba"])
    expect(cases.map((one) => one.basis)).toEqual(["pictures", "pictures", "source", "source"])
    expect(cases[0].directory).toBe(join(dir, JUDGE_DIR, "p01-ab"))
    expect(cases[0].request).toBe(promptOf("pictures"))
    expect(readFileSync(join(cases[0].directory, "REQUEST.md"), "utf8")).toBe("Make it calmer.")
    expect(listing(cases[0].directory)).toEqual([
      "REQUEST.md",
      "one/window-1.png",
      "start/window-1.png",
      "two/window-1.png",
    ])
  })

  test("`one` is `a` in the order ab and `b` in the order ba", async () => {
    const { cases } = await prepare()
    const one = (id) => readFileSync(join(cases.find((c) => c.id === id).directory, "one", "window-1.png"), "utf8")
    expect(one("p01-ab")).toBe("picture of school tools")
    expect(one("p01-ba")).toBe("picture of school full")
    expect(ORDERS).toEqual(["ab", "ba"])
  })

  test("a source case holds the page files and nothing else", async () => {
    const { cases } = await prepare()
    const source = cases.find((one) => one.id === "p02-ab")
    expect(listing(source.directory)).toEqual([
      "REQUEST.md",
      "one/assets/logo.svg",
      "one/index.html",
      "one/js/a.js",
      "one/style.css",
      "start/index.html",
      "two/assets/logo.svg",
      "two/index.html",
      "two/js/a.js",
      "two/style.css",
    ])
    expect(readFileSync(join(source.directory, "start", "index.html"), "utf8")).toBe("start hero")
  })

  test("nothing in a case names an arm, a build or an id of the key", async () => {
    const { cases } = await prepare()
    for (const one of cases) {
      for (const name of listing(one.directory)) for (const word of LEAKS) expect(name).not.toContain(word)
      for (const word of LEAKS) expect(one.request).not.toContain(word)
    }
  })

  test("a re-run replaces the directory of a case", async () => {
    const { cases } = await prepare()
    writeFileSync(join(cases[0].directory, "stale.txt"), "old")
    await prepare()
    expect(listing(cases[0].directory)).not.toContain("stale.txt")
  })

  test("a directory the pictures cannot be made of leaves its cases out", async () => {
    write(join(dir, "builds", "school", "tools-1"), { broken: "" })
    const stand = (directory, page, out) =>
      directory.endsWith(join("school", "tools-1")) ? { notRun: "the page did not load" } : shots(directory, page, out)
    const { cases, left } = await prepare({ shots: stand })
    expect(cases.map((one) => one.id)).toEqual(["p02-ab", "p02-ba"])
    expect(left.map((one) => one.id)).toEqual(["p01-ab", "p01-ba"])
    expect(left[0].why).toContain("the page did not load")
    expect(() => readdirSync(join(dir, JUDGE_DIR, "p01-ab"))).toThrow()
  })
})

describe("choiceOf and sideOf", () => {
  test("reads the first line when it has the form", () => {
    expect(choiceOf("CHOICE: one\nbecause")).toBe("one")
    expect(choiceOf("\n\n  choice:   Two  \nx")).toBe("two")
    expect(choiceOf("Choice: NONE")).toBe("none")
  })

  test("gives nothing without the form", () => {
    expect(choiceOf("")).toBeUndefined()
    expect(choiceOf(undefined)).toBeUndefined()
    expect(choiceOf("I think one.")).toBeUndefined()
    expect(choiceOf("CHOICE: maybe")).toBeUndefined()
    expect(choiceOf("CHOICE: one or two")).toBeUndefined()
  })

  test("a choice is a side by the order", () => {
    expect(sideOf("one", "ab")).toBe("a")
    expect(sideOf("two", "ab")).toBe("b")
    expect(sideOf("one", "ba")).toBe("b")
    expect(sideOf("two", "ba")).toBe("a")
    expect(sideOf("none", "ba")).toBe("none")
    expect(sideOf(undefined, "ab")).toBeUndefined()
    expect(sideOf("one", "xx")).toBeUndefined()
  })
})
