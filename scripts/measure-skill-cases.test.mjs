import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { caseFiles, EVAL_DIR, loadGrader, toolsOf, writeCases } from "./measure-skill-cases.mjs"

const OPTIONS = {
  skills: ["alpha", "beta-2"],
  tools: ["Read", "Skill"],
  turns: 8,
  seconds: 300,
  workspaceUrl: "http://127.0.0.1:4000/abc123",
}
const ONE = { id: "case-1", request: "  Check this page.\n" }

describe("loadGrader", () => {
  test("names the grader of a skill", () => {
    expect(loadGrader("alpha")).toBe("loads-alpha")
  })
})

describe("toolsOf", () => {
  test("gives the allowed and the granted tools", () => {
    expect(toolsOf({ name: "pkg", servers: ["srv"] }, ["t_a", "t_b"])).toEqual({
      allowed: [
        "Read",
        "Glob",
        "Grep",
        "Skill",
        "Bash",
        "Write",
        "Edit",
        "mcp__plugin_pkg_srv__t_a",
        "mcp__plugin_pkg_srv__t_b",
      ],
      grant: ["mcp__plugin_pkg_srv__*", "Bash", "Write", "Edit"],
    })
  })
})

describe("caseFiles", () => {
  test("gives the exact text of every file, in order", () => {
    const files = caseFiles(ONE, OPTIONS)
    expect([...files.keys()]).toEqual([
      "prompt.md",
      "case.yaml",
      "scaffold.sh",
      "graders/loads-alpha.md",
      "graders/loads-beta-2.md",
    ])
    expect(files.get("prompt.md")).toBe(
      "---\nmax_turns: 8\ntimeout_seconds: 300\nallowed_tools:\n  - Read\n  - Skill\n---\n\nCheck this page.\n",
    )
    expect(files.get("case.yaml")).toBe(
      'schema_version: "1.1"\nname: case-1\ncontext:\n  scaffold_script: scaffold.sh\n',
    )
    expect(files.get("scaffold.sh")).toBe(
      "#!/bin/bash\nset -euo pipefail\n" +
        "curl -sf --get --data-urlencode \"dir=$PWD\" 'http://127.0.0.1:4000/abc123/case-1' >/dev/null\n",
    )
    expect(files.get("graders/loads-alpha.md")).toBe(
      '---\ntype: tool_used\ntool: Skill\ninput_match: \'"skill"\\s*:\\s*"(?:[\\w-]+:)?alpha"\'\n---\n',
    )
    expect(files.get("graders/loads-beta-2.md")).toContain("?beta-2\"'")
  })

  test("writes a request in Japanese as it is", () => {
    const files = caseFiles({ id: "ja", request: "このページを確認して" }, OPTIONS)
    expect(files.get("prompt.md")).toEndWith("---\n\nこのページを確認して\n")
  })

  test("writes each judged grader as a file of type llm whose body is the criteria", () => {
    const judged = [{ name: "polite-2", criteria: "\n  The answer is polite.\n" }]
    const files = caseFiles({ ...ONE, judged }, OPTIONS)
    expect([...files.keys()].slice(-1)).toEqual(["graders/polite-2.md"])
    expect(files.get("graders/polite-2.md")).toBe("---\ntype: llm\n---\n\nThe answer is polite.\n")
  })

  test("gives the same files without judged graders as with an empty list", () => {
    expect(caseFiles({ ...ONE, judged: [] }, OPTIONS)).toEqual(caseFiles(ONE, OPTIONS))
    expect(caseFiles(ONE, OPTIONS).size).toBe(5)
  })

  test("throws for each invalid judged grader", () => {
    const ok = { name: "good", criteria: "Fine." }
    const bad = [
      [[{ ...ok, name: "Bad" }], "Bad"],
      [[{ ...ok, name: "-x" }], "-x"],
      [[{ ...ok, name: 5 }], "5"],
      [[{ ...ok, name: "loads-alpha" }], "loads-alpha"],
      [[ok, { ...ok }], "good"],
      [[{ ...ok, criteria: "  " }], "good"],
      [[{ ...ok, criteria: 5 }], "good"],
      [[{ ...ok, criteria: "--- x" }], "---"],
    ]
    for (const [judged, text] of bad) {
      expect(() => caseFiles({ ...ONE, judged }, OPTIONS)).toThrow(text)
    }
  })

  test("throws for each invalid value", () => {
    const bad = [
      [{ ...ONE, id: "-x" }, OPTIONS, "-x"],
      [{ ...ONE, id: "a/b" }, OPTIONS, "a/b"],
      [ONE, { ...OPTIONS, skills: ["Bad"] }, "Bad"],
      [ONE, { ...OPTIONS, tools: ["a b"] }, "a b"],
      [ONE, { ...OPTIONS, workspaceUrl: "http://example.com/abc" }, "example.com"],
      [ONE, { ...OPTIONS, workspaceUrl: "http://127.0.0.1:4000/abc'; rm" }, "rm"],
      [{ ...ONE, request: "   " }, OPTIONS, "blank"],
      [{ ...ONE, request: "--- x" }, OPTIONS, "---"],
      [{ ...ONE, request: 5 }, OPTIONS, "blank"],
      [ONE, { ...OPTIONS, turns: 0 }, "turns"],
      [ONE, { ...OPTIONS, turns: 1.5 }, "turns"],
      [ONE, { ...OPTIONS, seconds: 0 }, "seconds"],
    ]
    for (const [one, options, text] of bad) {
      expect(() => caseFiles(one, options)).toThrow(text)
    }
  })
})

describe("writeCases", () => {
  let copy
  beforeEach(() => {
    copy = mkdtempSync(join(tmpdir(), "measure-skill-cases-"))
  })
  afterEach(() => {
    rmSync(copy, { recursive: true, force: true })
  })

  test("writes the files and makes the scaffold executable", () => {
    const written = writeCases(copy, [ONE, { id: "case-2", request: "Another." }], OPTIONS)
    expect(written).toEqual([join(copy, EVAL_DIR, "case-1"), join(copy, EVAL_DIR, "case-2")])
    expect(readFileSync(join(written[0], "prompt.md"), "utf8")).toContain("Check this page.")
    expect(existsSync(join(written[1], "graders", "loads-beta-2.md"))).toBe(true)
    expect(statSync(join(written[0], "scaffold.sh")).mode & 0o111).not.toBe(0)
  })

  test("throws when two requests share an id", () => {
    expect(() => writeCases(copy, [ONE, { ...ONE }], OPTIONS)).toThrow("case-1")
    expect(existsSync(join(copy, EVAL_DIR))).toBe(false)
  })
})
