import { describe, expect, test } from "bun:test"
import { caseOf, taskData } from "./measure-skill-follow-data.mjs"

/** A task with a grader of the record, a message grader by `present` and one by `absent`. */
const TASK = {
  id: "page-one",
  skill: "webui-page",
  request: "Is the page okay?",
  record: [{ id: "ran", held: () => true }],
  message: [
    { id: "names-fault", present: /too wide/i, criteria: "PASS when it names the fault." },
    { id: "no-approval", absent: /looks good/, criteria: "PASS when nothing is approved." },
  ],
}

describe("caseOf", () => {
  test("gives the request and a judged grader for each message grader, and none for the record's", () => {
    expect(caseOf(TASK)).toEqual({
      id: "page-one",
      request: "Is the page okay?",
      judged: [
        { name: "judge-names-fault", criteria: "PASS when it names the fault." },
        { name: "judge-no-approval", criteria: "PASS when nothing is approved." },
      ],
    })
  })
})

describe("taskData", () => {
  test("reduces the record graders to their ids and the patterns to their source and flags", () => {
    const data = taskData(TASK)
    expect(data.record).toEqual([{ id: "ran" }])
    expect(data.message).toEqual([
      { id: "names-fault", present: "too wide", flags: "i", criteria: "PASS when it names the fault." },
      { id: "no-approval", absent: "looks good", flags: "", criteria: "PASS when nothing is approved." },
    ])
  })

  test("keeps the other fields of the task, and can be written as JSON", () => {
    const data = taskData(TASK)
    expect(data.skill).toBe("webui-page")
    expect(JSON.parse(JSON.stringify(data))).toEqual(data)
  })
})
