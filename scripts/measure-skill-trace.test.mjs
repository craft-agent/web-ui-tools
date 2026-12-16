import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { keptDirOf, keptTraceOf, readTrace, removeKept, skillName } from "./measure-skill-trace.mjs"

describe("readTrace", () => {
  const lines = [
    '{"type":"system","subtype":"init","model":"claude-opus-5-5","skills":["web-ui-tools:webui-page"]}',
    '{"type":"assistant","message":{"id":"msg_01A","content":[{"type":"thinking","thinking":""}]}}',
    '{"type":"assistant","message":{"id":"msg_01A","content":[{"type":"tool_use","name":"Skill","input":{"skill":"web-ui-tools:webui-design-craft","args":"x"}}]}}',
    '{"type":"user","message":{"content":[{"type":"tool_result","content":"Launching skill"}]}}',
    '{"type":"rate_limit_event","rate_limit_info":{}}',
    '{"type":"assistant","message":{"id":"msg_01B","content":[{"type":"tool_use","name":"Glob","input":{"pattern":"**/*"}}]}}',
    '{"type":"assistant","message":{"id":"msg_01C","content":[{"type":"tool_use","name":"Read","input":{"file_path":"/x/index.html"}}]}}',
    '{"type":"assistant","message":{"id":"msg_01C","content":[{"type":"tool_use","name":"Read","input":{"file_path":"/x/styles.css"}}]}}',
    '{"type":"result","subtype":"error_max_turns","num_turns":4}',
  ]
  test("reads the model, the calls and the end", () => {
    const trace = readTrace(lines.join("\n"))
    expect(trace.model).toBe("claude-opus-5-5")
    expect(trace.calls.map((call) => [call.turn, call.tool])).toEqual([
      [1, "Skill"],
      [2, "Glob"],
      [3, "Read"],
      [3, "Read"],
    ])
    expect(trace.calls[0].skill).toBe("web-ui-tools:webui-design-craft")
    expect(trace.calls[1].skill).toBeUndefined()
    expect(trace.ended).toBe("error_max_turns")
  })
  test("skips a blank line and a line that is no JSON object", () => {
    const trace = readTrace([lines[0], "", "not json", "[1]", lines[2]].join("\n"))
    expect(trace.calls).toHaveLength(1)
    expect(trace.model).toBe("claude-opus-5-5")
  })
  test("gives nothing for a text with no init and no result", () => {
    const trace = readTrace(lines[5])
    expect(trace.model).toBeUndefined()
    expect(trace.ended).toBeUndefined()
    expect(trace.calls).toHaveLength(1)
  })
  test("counts an assistant line without an id as a message of its own", () => {
    const part = '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read","input":{}}]}}'
    expect(readTrace([part, part].join("\n")).calls.map((call) => call.turn)).toEqual([1, 2])
  })
  test("marks a call whose result is an error as failed, and no other", () => {
    const use = (id, skill) =>
      `{"type":"assistant","message":{"id":"msg_${id}","content":[{"type":"tool_use","id":"${id}","name":"Skill","input":{"skill":"${skill}"}}]}}`
    const result = (id, flag) =>
      `{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"${id}"${flag},"content":"x"}]}}`
    const trace = readTrace(
      [
        use("a", "webui-page"),
        result("a", ',"is_error":true'),
        use("b", "web-ui-tools:webui-page"),
        result("b", ""),
        use("c", "verify"),
        result("c", ',"is_error":false'),
        result("none", ',"is_error":true'),
      ].join("\n"),
    )
    expect(trace.calls).toEqual([
      { turn: 1, tool: "Skill", skill: "webui-page", failed: true },
      { turn: 2, tool: "Skill", skill: "web-ui-tools:webui-page" },
      { turn: 3, tool: "Skill", skill: "verify" },
    ])
  })
})

describe("skillName", () => {
  test("drops the plugin's name only", () => {
    expect(skillName("web-ui-tools:webui-page", "web-ui-tools")).toBe("webui-page")
    expect(skillName("verify", "web-ui-tools")).toBe("verify")
    expect(skillName("other:thing", "web-ui-tools")).toBe("other:thing")
  })
})

describe("keptDirOf", () => {
  test("gives the directory two levels above a trace", () => {
    expect(keptDirOf("/private/tmp/e-6yhcJ8/out/trace.jsonl")).toBe("/private/tmp/e-6yhcJ8")
  })
  test("gives nothing for any other path", () => {
    expect(keptDirOf("/private/tmp/e-6yhcJ8/trace.jsonl")).toBeUndefined()
    expect(keptDirOf("/private/tmp/e/out/other.jsonl")).toBeUndefined()
    expect(keptDirOf(undefined)).toBeUndefined()
  })
})

describe("keptTraceOf", () => {
  test("gives the trace under the directory two levels above a working directory", () => {
    expect(keptTraceOf("/private/tmp/e-6yhcJ8/work/dir")).toBe("/private/tmp/e-6yhcJ8/out/trace.jsonl")
  })
  test("names a trace that keptDirOf takes back to the same directory", () => {
    expect(keptDirOf(keptTraceOf("/private/tmp/e-6yhcJ8/work/dir"))).toBe("/private/tmp/e-6yhcJ8")
  })
})

describe("removeKept", () => {
  const dirs = []
  const modes = []
  afterEach(() => {
    for (const path of modes.splice(0)) {
      try {
        chmodSync(path, 0o700)
      } catch {}
    }
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })
  const root = () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-kept-"))
    dirs.push(dir)
    return dir
  }
  const keep = (base, name, extra) => {
    const kept = join(base, name)
    mkdirSync(join(kept, "out"), { recursive: true })
    writeFileSync(join(kept, "out", "trace.jsonl"), "")
    mkdirSync(join(kept, "config"))
    mkdirSync(join(kept, "sealed", "home"), { recursive: true })
    writeFileSync(join(kept, "sealed", "home", "file"), "x")
    if (extra !== undefined) writeFileSync(join(kept, extra), "x")
    return kept
  }

  test("removes a sealed kept run once, even when listed twice", () => {
    const base = root()
    const kept = keep(base, "e-1")
    const trace = join(kept, "out", "trace.jsonl")
    modes.push(kept, join(kept, "sealed"))
    chmodSync(join(kept, "sealed"), 0o000)
    chmodSync(kept, 0o500)
    expect(removeKept([trace, trace])).toEqual({ removed: [kept], left: [] })
    expect(existsSync(kept)).toBe(false)
  })
  test("leaves a directory that holds another entry", () => {
    const base = root()
    const kept = keep(base, "e-2", "other.txt")
    expect(removeKept([join(kept, "out", "trace.jsonl")])).toEqual({ removed: [], left: [kept] })
    expect(existsSync(kept)).toBe(true)
  })
  test("lists a directory that does not exist as left", () => {
    const missing = join(root(), "e-3")
    expect(removeKept([join(missing, "out", "trace.jsonl")])).toEqual({ removed: [], left: [missing] })
  })
})
