import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { NO_WORKSPACE, sessionsOfRuns } from "./measure-skill-follow-runs.mjs"

/** The text of a trace of a session that said `done`. */
const TRACE = [
  '{"type":"system","subtype":"init","model":"m"}',
  '{"type":"result","subtype":"success","result":"done"}',
  "",
].join("\n")

/** The task that has no check of the page it leaves, and the one that has. */
const PLAIN = { id: "t1", skill: "s", record: [], message: [] }
const WITH_LEFT = { id: "t2", skill: "s", record: [], message: [], left: { page: "index.html" } }

let base
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "measure-skill-runs-"))
})
afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

/** A run of a case that ended with no error, with the trace at `trace`, if any. */
const runOf = (name, trace, index = 0) => ({ case: name, index, error: null, graders: {}, trace })

/** The options of a call, with the batch and the stand-in for `leftOf` given. */
const optionsOf = (extra = {}) => ({
  batch: [PLAIN, WITH_LEFT],
  name: "full",
  arm: "full",
  plugin: "p",
  skills: [],
  state: "/state",
  ...extra,
})

/** Writes a trace in the layout of a kept run, and gives its path; the run's working directory is made too. */
function keptRun(name) {
  const kept = join(base, name)
  mkdirSync(join(kept, "out"), { recursive: true })
  mkdirSync(join(kept, "home", "cwd"), { recursive: true })
  const trace = join(kept, "out", "trace.jsonl")
  writeFileSync(trace, TRACE)
  return { trace, cwd: join(kept, "home", "cwd") }
}

describe("sessionsOfRuns", () => {
  test("gives a session for each run, in the runs' order, with the task and the arm", async () => {
    const one = join(base, "one.jsonl")
    writeFileSync(one, TRACE)
    const sessions = await sessionsOfRuns([runOf("t1", one), runOf("t2", undefined)], optionsOf())
    expect(sessions.map((session) => [session.task, session.arm, session.ran])).toEqual([
      ["t1", "full", true],
      ["t2", "full", false],
    ])
    expect(sessions[1].reason).toBe("no_trace")
  })

  test("throws, naming the group, for a run of a case that is no task of it", async () => {
    await expect(sessionsOfRuns([runOf("other", undefined)], optionsOf({ name: "full, no engine" }))).rejects.toThrow(
      "the command gave a run of other, which is no task of full, no engine",
    )
  })

  test("copies the traces to the directory to keep them in, by arm, case and run", async () => {
    const one = join(base, "one.jsonl")
    writeFileSync(one, TRACE)
    const keepDirectory = join(base, "keep")
    mkdirSync(keepDirectory)
    await sessionsOfRuns([runOf("t1", one, 2), runOf("t2", undefined)], optionsOf({ keepDirectory, arm: "tools" }))
    expect(existsSync(join(keepDirectory, "tools-t1-3.jsonl"))).toBe(true)
    expect(existsSync(join(keepDirectory, "tools-t2-1.jsonl"))).toBe(false)
    expect(existsSync(one)).toBe(true)
  })

  test("checks the page a session left, in the directory it worked in", async () => {
    const { trace, cwd } = keptRun("kept")
    const asked = []
    const left = async (directory, page, options) => {
      asked.push([directory, page, options.stateDir])
      return { overflow: 0 }
    }
    const [session] = await sessionsOfRuns([runOf("t2", trace)], optionsOf({ left }))
    expect(session.left).toEqual({ overflow: 0 })
    expect(asked).toEqual([[cwd, "index.html", "/state"]])
  })

  test("says no_workspace when the directory the session worked in is not found, and checks nothing", async () => {
    const one = join(base, "one.jsonl")
    writeFileSync(one, TRACE)
    const left = async () => {
      throw new Error("not to be called")
    }
    const [session] = await sessionsOfRuns([runOf("t2", one)], optionsOf({ left }))
    expect(session.left).toEqual({ notRun: NO_WORKSPACE })
  })

  test("checks no page for a session that did not run or a task that has no check", async () => {
    const one = join(base, "one.jsonl")
    writeFileSync(one, TRACE)
    const left = async () => {
      throw new Error("not to be called")
    }
    const sessions = await sessionsOfRuns([runOf("t1", one), runOf("t2", undefined)], optionsOf({ left }))
    expect(sessions.every((session) => session.left === undefined)).toBe(true)
  })
})
