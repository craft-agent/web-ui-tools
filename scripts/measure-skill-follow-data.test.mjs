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

  test("keeps what a changed grader held before, with its pattern as source and flags, and why", () => {
    const changed = {
      id: "no-approval",
      absent: /looks good/,
      criteria: "PASS when nothing is approved.",
      was: { absent: /looks (?:good|fine)/i, criteria: "PASS when it is not said." },
      why: "It took a question for an approval.",
    }
    const data = taskData({ ...TASK, message: [changed] })
    expect(data.message).toEqual([
      {
        id: "no-approval",
        absent: "looks good",
        flags: "",
        criteria: "PASS when nothing is approved.",
        was: { absent: { source: "looks (?:good|fine)", flags: "i" }, criteria: "PASS when it is not said." },
        why: "It took a question for an approval.",
      },
    ])
    expect(JSON.parse(JSON.stringify(data))).toEqual(data)
  })

  test("keeps the other fields of the task, and can be written as JSON", () => {
    const data = taskData(TASK)
    expect(data.skill).toBe("webui-page")
    expect(JSON.parse(JSON.stringify(data))).toEqual(data)
  })
})
