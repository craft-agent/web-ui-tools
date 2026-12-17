import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  SESSIONS_FILE,
  alreadyHeld,
  buildName,
  buildSessionOf,
  changedOf,
  keepBuild,
  readKept,
  readSessions,
  writeKept,
  writeSessions,
} from "./measure-skill-build-collect.mjs"

/** The plugin and the skills of the package, as far as a session reads them. */
const OPTIONS = { plugin: "web-ui-tools", skills: ["webui-design-craft", "webui-motion"], arm: "full" }
/** A task, as far as a session reads it. */
const TASK = { id: "direction-studio", skill: "webui-design-craft" }

let base
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "measure-skill-build-"))
})
afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

/** Writes the files (a path and its text) under a new directory of `base` and gives its path. */
function directoryOf(name, files) {
  const root = join(base, name)
  mkdirSync(root, { recursive: true })
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

/** A run that ended with no error, whose graders say that these skills were loaded. */
const runOf = (graded, more = {}) => ({
  case: "direction-studio",
  index: 1,
  error: null,
  turns: 4,
  cost: 0.2,
  seconds: 5,
  graders: Object.fromEntries(OPTIONS.skills.map((skill) => [`loads-${skill}`, graded.includes(skill)])),
  ...more,
})
/** A trace that calls the `Skill` tool for these skills and ends with a message. */
const traceOf = (skills, said = "Done.") => ({
  model: "m",
  calls: skills.map((skill, at) => ({ turn: at + 1, tool: "Skill", skill })),
  ended: "success",
  said,
})

describe("buildName", () => {
  test("names a build by task, arm and the run's number", () => {
    expect(buildName("direction-studio", "tools", 0)).toBe("direction-studio/tools-1")
    expect(buildName("motion-stagger", "full", 1)).toBe("motion-stagger/full-2")
  })
})

describe("buildSessionOf", () => {
  test("gives a session that ran with its task, arm, whether the skill was loaded and its message", () => {
    const run = runOf(["webui-design-craft"])
    const session = buildSessionOf(run, traceOf(["web-ui-tools:webui-design-craft"], "Chose clay."), TASK, OPTIONS)
    expect(session).toMatchObject({
      task: "direction-studio",
      arm: "full",
      index: 1,
      ran: true,
      skill: true,
      said: "Chose clay.",
      loaded: ["webui-design-craft"],
    })
    expect(session.request).toBeUndefined()
  })

  test("says the skill was not loaded when another skill was", () => {
    const run = runOf(["webui-motion"])
    expect(buildSessionOf(run, traceOf(["webui-motion"]), TASK, OPTIONS)).toMatchObject({ ran: true, skill: false })
  })

  test("keeps only the reason of a session that did not run", () => {
    const session = buildSessionOf(runOf([]), undefined, TASK, OPTIONS)
    expect(session).toMatchObject({ task: "direction-studio", arm: "full", ran: false, reason: "no_trace" })
    expect(session.skill).toBeUndefined()
    expect(session.said).toBeUndefined()
  })
})

describe("changedOf", () => {
  test("gives the files that were added, removed or changed, sorted, and none for equal directories", () => {
    const start = directoryOf("start", { "index.html": "a", "old.txt": "x", "css/site.css": "1", "same.txt": "s" })
    const same = directoryOf("same", { "index.html": "a", "old.txt": "x", "css/site.css": "1", "same.txt": "s" })
    const build = directoryOf("build", { "index.html": "b", "css/site.css": "1", "same.txt": "s", "notes.md": "n" })
    expect(changedOf(start, same)).toEqual([])
    expect(changedOf(start, build)).toEqual(["index.html", "notes.md", "old.txt"])
  })

  test("writes a path below a directory with /", () => {
    const start = directoryOf("start", { "a.txt": "1" })
    const build = directoryOf("build", { "a.txt": "1", "assets/css/new.css": "x" })
    expect(changedOf(start, build)).toEqual(["assets/css/new.css"])
  })

  test("leaves the README at the top out, and no other", () => {
    const start = directoryOf("start", { "README.md": "http://preview.invalid/", "docs/README.md": "1" })
    const build = directoryOf("build", { "README.md": "http://127.0.0.1:1/", "docs/README.md": "2" })
    expect(changedOf(start, build)).toEqual(["docs/README.md"])
  })

  test("compares a link by where it points and follows none", () => {
    const start = directoryOf("start", { "a.txt": "1" })
    const build = directoryOf("build", { "a.txt": "1" })
    symlinkSync("a.txt", join(start, "one"))
    symlinkSync("a.txt", join(build, "one"))
    symlinkSync("a.txt", join(start, "two"))
    symlinkSync("elsewhere", join(build, "two"))
    symlinkSync(base, join(build, "loop"))
    expect(changedOf(start, build)).toEqual(["loop", "two"])
  })

  test("tells a link from a file with the same bytes", () => {
    const start = directoryOf("start", { "a.txt": "1", "b.txt": "1" })
    const build = directoryOf("build", { "a.txt": "1" })
    symlinkSync("a.txt", join(build, "b.txt"))
    expect(changedOf(start, build)).toEqual(["b.txt"])
  })
})

describe("keepBuild", () => {
  test("copies the workspace to its name below builds and says what changed", () => {
    const start = directoryOf("start", { "index.html": "a" })
    const workspace = directoryOf("workspace", { "index.html": "a", "styles.css": "x" })
    const dir = join(base, "kept")
    const session = { task: "direction-studio", arm: "full", index: 0 }
    expect(keepBuild(dir, session, workspace, start)).toEqual({
      build: "direction-studio/full-1",
      changed: ["styles.css"],
    })
    expect(readFileSync(join(dir, "builds", "direction-studio", "full-1", "styles.css"), "utf8")).toBe("x")
    expect(existsSync(workspace)).toBe(true)
  })

  test("keeps a link as a link", () => {
    const start = directoryOf("start", { "a.txt": "1" })
    const workspace = directoryOf("workspace", { "a.txt": "1" })
    symlinkSync("a.txt", join(workspace, "link"))
    const dir = join(base, "kept")
    keepBuild(dir, { task: "t", arm: "tools", index: 2 }, workspace, start)
    expect(readdirSync(join(dir, "builds", "t", "tools-3")).sort()).toEqual(["a.txt", "link"])
  })

  test("replaces a directory that is there already, which belongs to no session", () => {
    const start = directoryOf("start", { "a.txt": "1" })
    const left = directoryOf("left", { "a.txt": "2", "stale.txt": "s" })
    const workspace = directoryOf("workspace", { "a.txt": "3", "b.txt": "b" })
    const dir = join(base, "kept")
    const session = { task: "t", arm: "full", index: 0 }
    keepBuild(dir, session, left, start)
    expect(keepBuild(dir, session, workspace, start)).toEqual({ build: "t/full-1", changed: ["a.txt", "b.txt"] })
    const target = join(dir, "builds", "t", "full-1")
    expect(readdirSync(target).sort()).toEqual(["a.txt", "b.txt"])
    expect(readFileSync(join(target, "a.txt"), "utf8")).toBe("3")
  })
})

describe("the sessions file", () => {
  test("is nothing when there is none, and is read as it was written", () => {
    const dir = join(base, "kept")
    expect(readSessions(dir)).toBeUndefined()
    writeSessions(dir, { measurement: "skill-build", sessions: [{ task: "t" }] })
    expect(readSessions(dir)).toEqual({ measurement: "skill-build", sessions: [{ task: "t" }] })
    expect(readdirSync(dir)).toEqual([SESSIONS_FILE])
  })

  test("writes any other file of the directory the same way, and reads it back", () => {
    const dir = join(base, "kept")
    expect(readKept(dir, "blind.json")).toBeUndefined()
    writeKept(dir, "blind.json", { pairs: [] })
    expect(readKept(dir, "blind.json")).toEqual({ pairs: [] })
    expect(readdirSync(dir)).toEqual(["blind.json"])
  })

  test("throws for a file that is no JSON, rather than taking it for none", () => {
    writeFileSync(join(base, SESSIONS_FILE), "{")
    expect(() => readSessions(base)).toThrow()
  })
})

describe("alreadyHeld", () => {
  test("names the sessions of the call that the file has, by arm, task and run", () => {
    const held = [
      { task: "a", arm: "full", index: 0 },
      { task: "a", arm: "full", index: 1 },
      { task: "b", arm: "tools", index: 0 },
    ]
    const mine = [
      { task: "a", arm: "full", index: 1 },
      { task: "a", arm: "tools", index: 1 },
      { task: "b", arm: "tools", index: 0 },
    ]
    expect(alreadyHeld(held, mine)).toEqual(["full a run 2", "tools b run 1"])
    expect(alreadyHeld([], mine)).toEqual([])
  })
})
