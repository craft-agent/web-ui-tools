import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { COPY_GROUPS, copiesOf, groupKey, groupName } from "./measure-skill-follow-copies.mjs"

let base
let pristine
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "measure-skill-copies-"))
  pristine = join(base, "package")
  mkdirSync(join(pristine, ".claude-plugin"), { recursive: true })
  writeFileSync(
    join(pristine, ".claude-plugin", "plugin.json"),
    JSON.stringify({ name: "p", mcpServers: { a: { command: "node", args: ["x"] } } }),
  )
  mkdirSync(join(pristine, "skills", "one"), { recursive: true })
  writeFileSync(join(pristine, "skills", "one", "SKILL.md"), "x")
})
afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

/** The arguments of the server a copy's manifest gives. */
const serverArgs = (copy) =>
  JSON.parse(readFileSync(join(copy, ".claude-plugin", "plugin.json"), "utf8")).mcpServers.a.args

describe("the names of a group", () => {
  test("a group with the engine is named by its arm, and one without says so", () => {
    expect(COPY_GROUPS.map(groupName)).toEqual(["full", "tools", "full, no engine", "tools, no engine"])
    expect(COPY_GROUPS.map(groupKey)).toEqual(["full-engine", "tools-engine", "full-no-engine", "tools-no-engine"])
  })
})

describe("copiesOf", () => {
  test("makes the copy of the arm with the skills and gives it the state directory", () => {
    const copyOf = copiesOf({ runDir: base, pristine, state: "/state" })
    const copy = copyOf({ arm: "full", engine: true })
    expect(copy).toBe(join(base, "full-engine"))
    expect(existsSync(join(copy, "skills", "one", "SKILL.md"))).toBe(true)
    expect(serverArgs(copy)).toEqual(["x", "--state-dir", "/state"])
  })

  test("takes the skills from the copy of the arm without them", () => {
    const copy = copiesOf({ runDir: base, pristine, state: "/state" })({ arm: "tools", engine: true })
    expect(existsSync(join(copy, "skills"))).toBe(false)
    expect(existsSync(join(copy, ".claude-plugin", "plugin.json"))).toBe(true)
  })

  test("gives a copy without the engine an empty state directory of the run", () => {
    const copy = copiesOf({ runDir: base, pristine, state: "/state" })({ arm: "full", engine: false })
    expect(serverArgs(copy)).toEqual(["x", "--state-dir", join(base, "no-engine-state")])
    expect(readdirSync(join(base, "no-engine-state"))).toEqual([])
  })

  test("changes nothing of the package it copies from, and makes a copy once", () => {
    const copyOf = copiesOf({ runDir: base, pristine, state: "/state" })
    const group = { arm: "full", engine: true }
    const copy = copyOf(group)
    writeFileSync(join(copy, "marker"), "x")
    expect(copyOf(group)).toBe(copy)
    expect(existsSync(join(copy, "marker"))).toBe(true)
    expect(serverArgs(pristine)).toEqual(["x"])
    expect(existsSync(join(pristine, "skills", "one", "SKILL.md"))).toBe(true)
  })
})
