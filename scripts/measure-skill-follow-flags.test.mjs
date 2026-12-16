import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { flagsOf } from "./measure-skill-follow-flags.mjs"

/** The text `process.exit` is made to throw, so that a test can see a run end. */
const EXITED = "exited"
/** Two tasks, as far as the flags read them. */
const TASKS = [{ id: "page-overflow" }, { id: "image-color" }]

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
  test("gives the defaults for no flag", () => {
    expect(flagsOf([], TASKS)).toEqual({
      runs: 5,
      turns: 20,
      jobs: 4,
      model: undefined,
      judgeModel: "haiku",
      maxCost: undefined,
      claude: "claude",
      keepDirectory: undefined,
      arms: ["full", "tools"],
      tasks: TASKS,
      plantsOnly: false,
      agreed: false,
    })
  })

  test("reads every flag", () => {
    const argv = ["--runs", "2", "--turns", "9", "--jobs", "8", "--model", "m", "--judge-model", "j"]
    argv.push("--max-cost", "3", "--claude", "./fake", "--keep", "/k", "--task", "image", "--arm", "tools")
    argv.push("--plants", "--yes")
    expect(flagsOf(argv, TASKS)).toEqual({
      runs: 2,
      turns: 9,
      jobs: 8,
      model: "m",
      judgeModel: "j",
      maxCost: 3,
      claude: "./fake",
      keepDirectory: "/k",
      arms: ["tools"],
      tasks: [TASKS[1]],
      plantsOnly: true,
      agreed: true,
    })
  })

  test("ends the run for an arm that is none of the arms", () => {
    expect(() => flagsOf(["--arm", "nope"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual(["unknown --arm: nope; they are full, tools"])
  })

  test("ends the run when no task matches", () => {
    expect(() => flagsOf(["--task", "zzz"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual(["no task matches --task"])
  })

  test("ends the run for a number or a cost that is wrong, and says which flag", () => {
    expect(() => flagsOf(["--jobs", "9"], TASKS)).toThrow(EXITED)
    expect(() => flagsOf(["--max-cost", "0"], TASKS)).toThrow(EXITED)
    expect(errors).toEqual([
      "--jobs takes a whole number from 1 to 8, how many sessions run at once",
      "--max-cost takes a cost in dollars above 0",
    ])
  })
})
