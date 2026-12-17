import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { tmpdir } from "node:os"
import { join, relative, resolve } from "node:path"
import { ROOT } from "./check-shared.mjs"
import { flagsOf } from "./measure-skill-build-flags.mjs"

/** The text `process.exit` is made to throw, so that a test can see a run end. */
const EXITED = "exited"
/** Two tasks, as far as the flags read them. */
const TASKS = [{ id: "direction-studio" }, { id: "motion-stagger" }]
/** A directory outside the repository. */
const DIR = "/somewhere/builds"

let errors
let exit
let error
beforeEach(() => {
  errors = []
  error = spyOn(console, "error").mockImplementation((text) => errors.push(text))
  exit = spyOn(process, "exit").mockImplementation(() => {
    throw new Error(EXITED)
  })
})
afterEach(() => {
  exit.mockRestore()
  error.mockRestore()
})

describe("flagsOf", () => {
  test("gives the defaults for the flags a batch needs", () => {
    expect(flagsOf(["--dir", DIR], TASKS)).toEqual({
      mode: "batch",
      dir: DIR,
      runs: 2,
      turns: 60,
      jobs: 4,
      model: undefined,
      maxCost: undefined,
      claude: "claude",
      arms: ["full", "tools"],
      tasks: TASKS,
      agreed: false,
      early: false,
    })
  })

  test("reads every flag, and makes the directory absolute", () => {
    const relativeDir = relative(process.cwd(), join(tmpdir(), "kept"))
    const argv = ["--dir", relativeDir, "--runs", "3", "--turns", "9", "--jobs", "8", "--model", "m", "--max-cost", "3"]
    argv.push("--claude", "./fake", "--task", "motion", "--arm", "tools", "--yes", "--early")
    expect(flagsOf(argv, TASKS)).toEqual({
      mode: "batch",
      dir: join(tmpdir(), "kept"),
      runs: 3,
      turns: 9,
      jobs: 8,
      model: "m",
      maxCost: 3,
      claude: "./fake",
      arms: ["tools"],
      tasks: [TASKS[1]],
      agreed: true,
      early: true,
    })
  })

  test("names the mode without its dashes", () => {
    for (const mode of ["facts", "pairs", "serve", "judge", "report"]) {
      expect(flagsOf([`--${mode}`, "--dir", DIR], TASKS).mode).toBe(mode)
    }
  })

  test("needs no directory for --starts, and takes one when it is given", () => {
    expect(flagsOf(["--starts"], TASKS)).toMatchObject({ mode: "starts", dir: undefined })
    expect(flagsOf(["--starts", "--dir", DIR], TASKS)).toMatchObject({ mode: "starts", dir: DIR })
  })

  test("ends the run for two modes", () => {
    expect(() => flagsOf(["--facts", "--judge", "--dir", DIR], TASKS)).toThrow(EXITED)
    expect(errors).toEqual(["--facts and --judge cannot be given together"])
  })

  test("ends the run for a missing directory in every mode but --starts", () => {
    expect(() => flagsOf([], TASKS)).toThrow(EXITED)
    expect(() => flagsOf(["--report"], TASKS)).toThrow(EXITED)
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain("--dir")
  })

  test("ends the run for a directory inside the repository", () => {
    expect(() => flagsOf(["--dir", join(ROOT, "out")], TASKS)).toThrow(EXITED)
    expect(() => flagsOf(["--dir", ROOT], TASKS)).toThrow(EXITED)
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain("outside the repository")
  })

  test("takes a directory beside the repository", () => {
    const beside = `${resolve(ROOT)}-builds`
    expect(flagsOf(["--dir", beside], TASKS).dir).toBe(beside)
  })

  test("ends the run for an arm that is none of the arms", () => {
    expect(() => flagsOf(["--dir", DIR, "--arm", "nope"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual(["unknown --arm: nope; they are full, tools"])
  })

  test("ends the run when no task matches", () => {
    expect(() => flagsOf(["--dir", DIR, "--task", "zzz"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual(["no task matches --task"])
  })

  test("ends the run for a number or a cost that is wrong, and says which flag", () => {
    expect(() => flagsOf(["--dir", DIR, "--jobs", "9"], TASKS)).toThrow(EXITED)
    expect(() => flagsOf(["--dir", DIR, "--max-cost", "0"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual([
      "--jobs takes a whole number from 1 to 8, how many sessions run at once",
      "--max-cost takes a cost in dollars above 0",
    ])
  })
})
