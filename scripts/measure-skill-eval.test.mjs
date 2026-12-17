import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { endOf, evalArgs, runEval, runsOf } from "./measure-skill-eval.mjs"

const OPTIONS = { runs: 2, jobs: 3, resultFile: "/r/result.json", outputDir: "/r/out", grant: ["Read", "Glob"] }
const BASE = [
  "plugin",
  "eval",
  "/copy",
  "--ablation",
  "none",
  "--runs",
  "2",
  "--concurrency",
  "3",
  "--mocks",
  "off",
  "--scaffold",
  "--trust-plugin",
  "--no-publish",
  "--keep-temp",
  "--threshold",
  "0",
  "--output-dir",
  "/r/out",
  "--json",
  "/r/result.json",
]

describe("evalArgs", () => {
  test("gives the arguments without a model or a cost", () => {
    expect(evalArgs("/copy", OPTIONS)).toEqual([...BASE, "--allow-tools", "Read", "Glob"])
  })
  test("adds the model and the cost before the grant, which comes last", () => {
    expect(evalArgs("/copy", { ...OPTIONS, model: "m", maxCost: 1.5 })).toEqual([
      ...BASE,
      "--model",
      "m",
      "--max-cost-usd",
      "1.5",
      "--allow-tools",
      "Read",
      "Glob",
    ])
  })
})

describe("evalArgs with a judge model", () => {
  test("adds the judge model after the cost and before the grant", () => {
    expect(evalArgs("/copy", { ...OPTIONS, model: "m", maxCost: 1.5, judgeModel: "j" })).toEqual([
      ...BASE,
      "--model",
      "m",
      "--max-cost-usd",
      "1.5",
      "--judge-model",
      "j",
      "--allow-tools",
      "Read",
      "Glob",
    ])
  })
  test("adds the judge model alone before the grant", () => {
    expect(evalArgs("/copy", { ...OPTIONS, judgeModel: "j" })).toEqual([
      ...BASE,
      "--judge-model",
      "j",
      "--allow-tools",
      "Read",
      "Glob",
    ])
  })
})

describe("runEval", () => {
  const dirs = []
  const temp = () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-eval-"))
    dirs.push(dir)
    return dir
  }
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  test("passes the lines of standard error and reads the result", async () => {
    const resultFile = join(temp(), "result.json")
    const script = `require("fs").writeFileSync(${JSON.stringify(resultFile)}, '{"a":1}');
      process.stderr.write("one\\ntwo\\nthree"); process.exitCode = 3`
    const lines = []
    const outcome = await runEval(process.execPath, ["-e", script], { resultFile, onLine: (line) => lines.push(line) })
    expect(lines).toEqual(["one", "two", "three"])
    expect(outcome.status).toBe(3)
    expect(outcome.result).toEqual({ a: 1 })
  })
  test("gives no result when the command leaves no file", async () => {
    const resultFile = join(temp(), "none.json")
    const outcome = await runEval(process.execPath, ["-e", ""], { resultFile })
    expect(outcome.status).toBe(0)
    expect(outcome.result).toBeUndefined()
  })
  test("rejects with notRun for a command that does not exist", async () => {
    const error = await runEval("no-such-command-for-skill-eval", []).catch((caught) => caught)
    expect(error.notRun).toBe(true)
    expect(error.message).toBe("no-such-command-for-skill-eval is not on PATH")
  })
})

describe("runsOf", () => {
  const run = {
    turns: 4,
    costUsd: 0.13,
    judgeCostUsd: 0.02,
    durationSeconds: 5,
    error: "exit 1: Reached maximum number of turns (3)",
    tracePath: "/private/tmp/e-6yhcJ8/out/trace.jsonl",
    graders: [
      { name: "loads-a", passed: true, explanation: "x" },
      { name: "loads-b", passed: false, explanation: "y" },
    ],
  }
  test("gives every field of a run", () => {
    expect(runsOf({ cases: [{ name: "c1", arms: { with: [run] } }] })).toEqual([
      {
        case: "c1",
        index: 0,
        error: run.error,
        turns: 4,
        cost: 0.13,
        judgeCost: 0.02,
        seconds: 5,
        graders: { "loads-a": true, "loads-b": false },
        votes: {},
        trace: run.tracePath,
      },
    ])
  })
  test("gives the votes of the graders that have them as an array, by grader name", () => {
    const judged = {
      graders: [
        { name: "judge-a", passed: true, judgeVotes: [true, false, true] },
        { name: "judge-b", passed: false, judgeVotes: "none" },
        { name: "loads-a", passed: true },
      ],
    }
    const [entry] = runsOf({ cases: [{ name: "c", arms: { with: [judged] } }] })
    expect(entry.votes).toEqual({ "judge-a": [true, false, true] })
    expect(entry.graders).toEqual({ "judge-a": true, "judge-b": false, "loads-a": true })
  })
  test("indexes the runs of a case", () => {
    const runs = runsOf({ cases: [{ name: "c", arms: { with: [run, run] } }] })
    expect(runs.map((entry) => entry.index)).toEqual([0, 1])
  })
  test("gives no trace and a null error for a run without them", () => {
    const [entry] = runsOf({ cases: [{ name: "c", arms: { with: [{ turns: 1, graders: [] }] } }] })
    expect(entry.trace).toBeUndefined()
    expect(entry.error).toBeNull()
    expect(entry.judgeCost).toBeUndefined()
  })
  test("gives nothing for a result without cases", () => {
    expect(runsOf({})).toEqual([])
  })
})

describe("endOf", () => {
  test("tells how a run ended", () => {
    expect(endOf(null)).toBe("done")
    expect(endOf(undefined)).toBe("done")
    expect(endOf("exit 1: Reached maximum number of turns (3)")).toBe("cap")
    expect(endOf("exit 2: boom")).toBe("failed")
  })
})
