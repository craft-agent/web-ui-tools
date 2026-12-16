import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import {
  agreementText,
  costLimit,
  makeRunDir,
  notStartedLine,
  ranLine,
  removeRun,
  traceOf,
  wholeNumber,
} from "./measure-skill-run.mjs"

/** The text `process.exit` is made to throw, so that a test can see a run end. */
const EXITED = "exited"

let directory
let errors
let exit
let error
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "skill-run-test-"))
  errors = []
  error = spyOn(console, "error").mockImplementation((text) => errors.push(text))
  exit = spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`${EXITED} ${code}`)
  })
})
afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
  exit.mockRestore()
  error.mockRestore()
})

describe("wholeNumber", () => {
  test("gives the fallback when the flag is absent, and the number when it is there", () => {
    expect(wholeNumber([], "--runs", 3, 1, Infinity, "how many")).toBe(3)
    expect(wholeNumber(["--runs", "7"], "--runs", 3, 1, Infinity, "how many")).toBe(7)
  })

  test("ends the run, saying what the number is, for a value that is not a whole number in range", () => {
    for (const value of ["0", "2.5", "x", "9"]) {
      expect(() => wholeNumber(["--jobs", value], "--jobs", 4, 1, 8, "how many at once")).toThrow(`${EXITED} 1`)
    }
    expect(errors).toEqual(Array(4).fill("--jobs takes a whole number from 1 to 8, how many at once"))
  })

  test("leaves the upper bound out of the message when there is none", () => {
    expect(() => wholeNumber(["--runs", "0"], "--runs", 3, 1, Infinity, "how many")).toThrow(EXITED)
    expect(errors).toEqual(["--runs takes a whole number from 1, how many"])
  })
})

describe("costLimit", () => {
  test("gives nothing without the flag, and the cost with it", () => {
    expect(costLimit([])).toBeUndefined()
    expect(costLimit(["--max-cost", "1.5"])).toBe(1.5)
  })

  test("ends the run for a cost that is not above 0", () => {
    for (const value of ["0", "-1", "x"]) {
      expect(() => costLimit(["--max-cost", value])).toThrow(EXITED)
    }
    expect(errors[0]).toBe("--max-cost takes a cost in dollars above 0")
  })
})

describe("agreementText", () => {
  test("says how many sessions would run, on which account, and what to pass", () => {
    expect(agreementText({ sessions: 6, claude: "claude", size: "2 tasks, 3 runs each" })).toBe(
      "6 sessions of a model would run on the account claude is signed in to: 2 tasks, 3 runs each. " +
        "Pass --yes once the person they are billed to has agreed.",
    )
  })

  test("names the limit on cost when there is one", () => {
    expect(agreementText({ sessions: 1, claude: "c", size: "s", maxCost: 2 })).toContain(
      "s, up to $2 at list price. Pass",
    )
  })
})

describe("makeRunDir", () => {
  test("makes a directory under the temporary directory, named by the measurement", () => {
    const made = makeRunDir("skill-test")
    try {
      expect(existsSync(made)).toBe(true)
      expect(basename(made)).toMatch(/^web-ui-skill-test-/)
    } finally {
      rmSync(made, { recursive: true, force: true })
    }
  })
})

describe("traceOf", () => {
  test("gives nothing for a run with no trace or a trace that is gone", () => {
    expect(traceOf({})).toBeUndefined()
    expect(traceOf({ trace: join(directory, "missing.jsonl") })).toBeUndefined()
  })

  test("reads the trace that is there", () => {
    const file = join(directory, "trace.jsonl")
    writeFileSync(file, '{"type":"system","subtype":"init","model":"m"}\n')
    expect(traceOf({ trace: file }).model).toBe("m")
  })
})

describe("the lines of progress", () => {
  test("a group not started says what the batch has cost", () => {
    expect(notStartedLine("full", 1.234)).toBe("full: not started, the batch has cost $1.23")
  })

  test("a group that ended says how many sessions ran and what it cost", () => {
    expect(ranLine("full", 3, 4, { costUsd: 0.5 })).toBe("full: 3 of 4 sessions ran, $0.50 at list price")
    expect(ranLine("full", 0, 4, {})).toBe("full: 0 of 4 sessions ran, $0.00 at list price")
  })

  test("a group that stopped early says why", () => {
    expect(ranLine("tools", 1, 2, { costUsd: 1, partial: true, partialReason: "cost cap" })).toBe(
      "tools: 1 of 2 sessions ran, $1.00 at list price, stopped early: cost cap",
    )
  })
})

describe("removeRun", () => {
  test("removes the run's directory, and takes no run directory to be none", () => {
    const runDir = join(directory, "run")
    mkdirSync(runDir)
    writeFileSync(join(runDir, "file"), "x")
    removeRun({ kept: [], work: undefined, runDir })
    expect(existsSync(runDir)).toBe(false)
    expect(() => removeRun({ kept: [], work: { made: [] }, runDir: undefined })).not.toThrow()
  })

  test("says which kept directory it leaves as it is", () => {
    const kept = join(directory, "other")
    mkdirSync(join(kept, "out"), { recursive: true })
    mkdirSync(join(kept, "strange"))
    writeFileSync(join(kept, "out", "trace.jsonl"), "")
    removeRun({ kept: [join(kept, "out", "trace.jsonl")], work: undefined, runDir: undefined })
    expect(errors).toEqual([`left as it is: ${kept}`])
    expect(existsSync(kept)).toBe(true)
  })
})
