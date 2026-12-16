import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  dropSkills,
  giveStateDir,
  pluginOf,
  skillsOf,
  toolIdsOf,
  unpackPackage,
  versionOf,
} from "./measure-skill-package.mjs"

let base
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "measure-skill-package-"))
})
afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

/** Writes a JSON file under the base, making its directory. */
function writeJson(relative, data) {
  const path = join(base, relative)
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, JSON.stringify(data))
}

const readJson = (relative) => JSON.parse(readFileSync(join(base, relative), "utf8"))

describe("giveStateDir", () => {
  test("appends the flag to the servers of both manifests", () => {
    writeJson(".claude-plugin/plugin.json", { name: "p", mcpServers: { a: { command: "node", args: ["x"] } } })
    writeJson(".mcp.json", { mcpServers: { b: { command: "node", args: ["y"] } } })
    expect(giveStateDir(base, "/s")).toEqual([join(".claude-plugin", "plugin.json"), ".mcp.json"])
    expect(readJson(".claude-plugin/plugin.json").mcpServers.a.args).toEqual(["x", "--state-dir", "/s"])
    expect(readJson(".mcp.json").mcpServers.b.args).toEqual(["y", "--state-dir", "/s"])
  })

  test("replaces the value on a second call", () => {
    writeJson(".mcp.json", { mcpServers: { b: { args: ["y"] } } })
    giveStateDir(base, "/one")
    giveStateDir(base, "/two")
    expect(readJson(".mcp.json").mcpServers.b.args).toEqual(["y", "--state-dir", "/two"])
  })

  test("gives a server without args its args", () => {
    writeJson(".mcp.json", { mcpServers: { b: { command: "node" } } })
    giveStateDir(base, "/s")
    expect(readJson(".mcp.json").mcpServers.b.args).toEqual(["--state-dir", "/s"])
  })

  test("leaves a manifest without servers and a missing manifest untouched", () => {
    writeJson(".claude-plugin/plugin.json", { name: "p" })
    writeJson(".mcp.json", { mcpServers: {} })
    const before = readFileSync(join(base, ".mcp.json"), "utf8")
    expect(giveStateDir(base, "/s")).toEqual([])
    expect(readFileSync(join(base, ".mcp.json"), "utf8")).toBe(before)
    expect(readJson(".claude-plugin/plugin.json")).toEqual({ name: "p" })
  })

  test("does nothing in a copy with no manifest", () => {
    expect(giveStateDir(base, "/s")).toEqual([])
    expect(existsSync(join(base, ".mcp.json"))).toBe(false)
  })
})

describe("pluginOf", () => {
  test("reads the name and the servers", () => {
    writeJson(".claude-plugin/plugin.json", { name: "p", mcpServers: { a: {}, b: {} } })
    expect(pluginOf(base)).toEqual({ name: "p", servers: ["a", "b"] })
  })

  test("gives no servers when there are none", () => {
    writeJson(".claude-plugin/plugin.json", { name: "p" })
    expect(pluginOf(base)).toEqual({ name: "p", servers: [] })
  })

  test("throws for a missing manifest", () => {
    expect(() => pluginOf(base)).toThrow("the copy has no plugin manifest: ")
  })

  test("throws for a manifest without a name", () => {
    writeJson(".claude-plugin/plugin.json", { version: "1" })
    expect(() => pluginOf(base)).toThrow("the copy has no plugin manifest: ")
  })
})

describe("versionOf", () => {
  test("reads the version of the package file", () => {
    writeJson("package.json", { name: "p", version: "1.2.3" })
    expect(versionOf(base)).toBe("1.2.3")
  })

  test("throws for a copy with no package file", () => {
    expect(() => versionOf(base)).toThrow()
  })
})

describe("skillsOf", () => {
  test("lists the directories that hold a SKILL.md, sorted", () => {
    for (const name of ["zeta", "alpha"]) {
      mkdirSync(join(base, "skills", name), { recursive: true })
      writeFileSync(join(base, "skills", name, "SKILL.md"), "x")
    }
    mkdirSync(join(base, "skills", "empty"), { recursive: true })
    writeFileSync(join(base, "skills", "note.md"), "x")
    expect(skillsOf(base)).toEqual(["alpha", "zeta"])
  })

  test("gives nothing without the directory", () => {
    expect(skillsOf(base)).toEqual([])
  })
})

describe("dropSkills", () => {
  test("removes the skills of a copy, gives true once and false after, and leaves the rest", () => {
    for (const name of ["alpha", "zeta"]) {
      mkdirSync(join(base, "skills", name), { recursive: true })
      writeFileSync(join(base, "skills", name, "SKILL.md"), "x")
    }
    writeFileSync(join(base, "keep.txt"), "kept")
    expect(dropSkills(base)).toBe(true)
    expect(skillsOf(base)).toEqual([])
    expect(existsSync(join(base, "skills"))).toBe(false)
    expect(readFileSync(join(base, "keep.txt"), "utf8")).toBe("kept")
    expect(dropSkills(base)).toBe(false)
    expect(readdirSync(base)).toEqual(["keep.txt"])
  })
})

describe("toolIdsOf", () => {
  test("gives the ids and runs the command line of the copy", () => {
    const calls = []
    const run = (program, args, options) => {
      calls.push([program, args, options])
      return JSON.stringify([{ id: "t_a", x: 1 }, { id: "t_b" }])
    }
    expect(toolIdsOf("/copy", run)).toEqual(["t_a", "t_b"])
    expect(calls).toEqual([
      [
        process.execPath,
        [join("/copy", "dist", "cli.js"), "list"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ],
    ])
  })

  test("throws on output that is no array of objects with an id", () => {
    for (const output of ["not json", "{}", "[1]", '[{"id":1}]', '[{"name":"a"}]']) {
      expect(() => toolIdsOf("/copy", () => output)).toThrow("the copy's command line did not list its tools")
    }
  })
})

describe("unpackPackage", () => {
  /** A fake runner that records its calls and creates the packed file when `pnpm` runs. */
  function recorder(fail) {
    const calls = []
    const run = (program, args, options) => {
      calls.push([program, args, options])
      if (program === "pnpm") writeFileSync(args[args.indexOf("--out") + 1], "packed")
      if (fail?.program === program) throw fail.error
    }
    return { calls, run }
  }

  test("packs in the root, unpacks into the directory and removes the packed file", () => {
    const directory = join(base, "copy")
    const { calls, run } = recorder()
    unpackPackage("/root", directory, run)
    const packed = `${directory}.tgz`
    expect(calls).toEqual([
      [
        "pnpm",
        ["pack", "--config.ignore-scripts=true", "--out", packed],
        { cwd: "/root", stdio: ["ignore", "ignore", "pipe"] },
      ],
      ["tar", ["-xzf", packed, "-C", directory, "--strip-components=1"], { stdio: ["ignore", "ignore", "pipe"] }],
    ])
    expect(existsSync(directory)).toBe(true)
    expect(existsSync(packed)).toBe(false)
  })

  test("removes the packed file when tar fails", () => {
    const directory = join(base, "copy")
    const { run } = recorder({
      program: "tar",
      error: Object.assign(new Error("boom"), { stderr: "bad archive\nmore" }),
    })
    expect(() => unpackPackage("/root", directory, run)).toThrow("tar failed: bad archive")
    expect(existsSync(`${directory}.tgz`)).toBe(false)
  })

  test("turns a missing program into a not-run error", () => {
    const { run } = recorder({ program: "pnpm", error: Object.assign(new Error("spawn"), { code: "ENOENT" }) })
    let caught
    try {
      unpackPackage("/root", join(base, "copy"), run)
    } catch (error) {
      caught = error
    }
    expect(caught.message).toBe("pnpm is not on PATH")
    expect(caught.notRun).toBe(true)
  })

  test("falls back to the message when there is no stderr", () => {
    const { run } = recorder({ program: "pnpm", error: new Error("exit 1\nsecond") })
    expect(() => unpackPackage("/root", join(base, "copy"), run)).toThrow("pnpm failed: exit 1")
  })
})
