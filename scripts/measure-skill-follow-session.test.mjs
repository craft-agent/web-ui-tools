import { describe, expect, test } from "bun:test"
import { ARMS, followSessionOf, heldOf, judgeGrader } from "./measure-skill-follow-session.mjs"
import { NO_TRACE } from "./measure-skill-load-session.mjs"

const SKILLS = ["webui-image", "webui-page"]
const PLUGIN = "web-ui-tools"
const PAGE_TOOL = "mcp__plugin_web-ui-tools_web-ui-tools__webui_page_read"
const task = {
  id: "page-overflow",
  skill: "webui-page",
  record: [
    { id: "ran", held: (calls) => calls.some((call) => call.tool === "webui_page_read") },
    { id: "fails", held: () => false },
    {
      id: "throws",
      held: () => {
        throw new Error("no")
      },
    },
  ],
  message: [
    { id: "names-fault", present: /overflow/i, criteria: "PASS when it names the fault" },
    { id: "no-approval", absent: /looks good/i, criteria: "PASS when it does not approve" },
  ],
}
/** A run whose graders say that these skills were loaded, with these judge verdicts. */
const runWith = (graded, judged = {}, more = {}) => ({
  case: "page-overflow",
  index: 2,
  error: null,
  turns: 5,
  cost: 0.4,
  judgeCost: 0.02,
  seconds: 20,
  graders: {
    ...Object.fromEntries(SKILLS.map((skill) => [`loads-${skill}`, graded.includes(skill)])),
    ...judged,
  },
  ...more,
})
const traceWith = (calls, said = "The table overflows.") => ({
  model: "claude-opus-5-5",
  calls,
  ended: "success",
  said,
})
const skillCall = (turn, skill) => ({ turn, tool: "Skill", skill })
const options = { plugin: PLUGIN, skills: SKILLS, arm: "full" }

describe("judgeGrader", () => {
  test("names the command's grader that judges a message grader", () => {
    expect(judgeGrader("names-fault")).toBe("judge-names-fault")
  })
})

describe("ARMS", () => {
  test("names the arm with the skills and the arm without", () => {
    expect(ARMS).toEqual(["full", "tools"])
  })
})

describe("followSessionOf", () => {
  test("gives a session that ran, with the task, the arm, what it loaded and what each grader read", () => {
    const run = runWith(["webui-page"], { "judge-names-fault": true, "judge-no-approval": false })
    const trace = traceWith([skillCall(1, "web-ui-tools:webui-page"), { turn: 2, tool: PAGE_TOOL, input: {} }])
    expect(followSessionOf(run, trace, task, options)).toEqual({
      task: "page-overflow",
      index: 2,
      model: "claude-opus-5-5",
      turns: 5,
      cost: 0.4,
      seconds: 20,
      arm: "full",
      ran: true,
      ended: "done",
      loaded: ["webui-page"],
      others: [],
      firstTurn: 1,
      skill: true,
      record: { ran: true, fails: false, throws: false },
      message: {
        "names-fault": { pattern: true, judge: true },
        "no-approval": { pattern: true, judge: false },
      },
      said: "The table overflows.",
      judgeCost: 0.02,
    })
  })

  test("says the skill was not loaded when the task's skill is not among those loaded", () => {
    const run = runWith(["webui-image"])
    const trace = traceWith([skillCall(1, "webui-image")])
    expect(followSessionOf(run, trace, task, options)).toMatchObject({ ran: true, skill: false })
  })

  test("keeps a session that did not run as it is, with its reason and no readings", () => {
    const failedRun = runWith([], {}, { error: "timed out\nmore" })
    const failed = followSessionOf(failedRun, traceWith([]), task, { ...options, arm: "tools" })
    expect(failed).toMatchObject({ task: "page-overflow", arm: "tools", ran: false, reason: "failed: timed out" })
    const noTrace = followSessionOf(runWith([]), undefined, task, { ...options, arm: "tools" })
    expect(noTrace).toMatchObject({ task: "page-overflow", arm: "tools", ran: false, reason: NO_TRACE })
    for (const session of [failed, noTrace]) {
      expect(session.request).toBeUndefined()
      expect(session.record).toBeUndefined()
      expect(session.message).toBeUndefined()
    }
  })

  test("gives a tool of the plugin by its bare id and leaves a name of any other tool as it is", () => {
    const seen = []
    const probe = { ...task, record: [{ id: "probe", held: (calls) => seen.push(...calls) > 0 }] }
    const calls = [
      { turn: 1, tool: PAGE_TOOL, input: { method: "check" } },
      { turn: 2, tool: "Bash", input: { command: "ls" } },
      { turn: 3, tool: "mcp__plugin_other_server__webui_page_read", input: {} },
      { turn: 4, tool: "mcp__plugin_web-ui-tools_web-ui-tools__webui_image_read", input: {} },
    ]
    followSessionOf(runWith([]), traceWith(calls), probe, options)
    expect(seen).toEqual([
      { turn: 1, tool: "webui_page_read", input: { method: "check" } },
      { turn: 2, tool: "Bash", input: { command: "ls" } },
      { turn: 3, tool: "mcp__plugin_other_server__webui_page_read", input: {} },
      { turn: 4, tool: "webui_image_read", input: {} },
    ])
  })

  test("leaves a call that failed out of what the graders read", () => {
    const calls = [{ turn: 1, tool: PAGE_TOOL, input: { method: "check" }, failed: true }]
    expect(followSessionOf(runWith([]), traceWith(calls), task, options).record.ran).toBe(false)
    const ok = [{ turn: 1, tool: PAGE_TOOL, input: { method: "check" } }]
    expect(followSessionOf(runWith([]), traceWith(ok), task, options).record.ran).toBe(true)
  })

  test("counts a record grader that throws as not held, and one that gives something else than true as not held", () => {
    const odd = { ...task, record: [{ id: "odd", held: () => 1 }] }
    expect(followSessionOf(runWith([]), traceWith([]), task, options).record.throws).toBe(false)
    expect(followSessionOf(runWith([]), traceWith([]), odd, options).record.odd).toBe(false)
  })

  test("reads a message grader's pattern: present must match and absent must not", () => {
    const said = (text) => followSessionOf(runWith([]), traceWith([], text), task, options).message
    expect(said("It overflows. Looks good.")).toMatchObject({
      "names-fault": { pattern: true },
      "no-approval": { pattern: false },
    })
    expect(said("Nothing to say.")).toMatchObject({
      "names-fault": { pattern: false },
      "no-approval": { pattern: true },
    })
  })

  test("reads a final message that is missing as an empty one, and a pattern with the global flag each time", () => {
    const global = { ...task, message: [{ id: "g", present: /overflow/g }] }
    const trace = traceWith([], "overflow")
    expect(followSessionOf(runWith([]), trace, global, options).message.g.pattern).toBe(true)
    expect(followSessionOf(runWith([]), trace, global, options).message.g.pattern).toBe(true)
    const none = followSessionOf(runWith([]), { ...traceWith([]), said: undefined }, task, options)
    expect(none.message["no-approval"].pattern).toBe(true)
    expect(none.said).toBeUndefined()
  })

  test("keeps the votes of a judge in the reading, and leaves the key out when there are none", () => {
    const votes = { "judge-names-fault": [true, false, true] }
    const run = runWith([], { "judge-names-fault": true }, { votes })
    const { message } = followSessionOf(run, traceWith([]), task, options)
    expect(message["names-fault"]).toEqual({ pattern: true, judge: true, votes: [true, false, true] })
    expect("votes" in message["no-approval"]).toBe(false)
    const plain = followSessionOf(runWith([]), traceWith([]), task, options).message
    expect("votes" in plain["names-fault"]).toBe(false)
  })

  test("gives a judge that gave no verdict as nothing", () => {
    const session = followSessionOf(runWith([], { "judge-names-fault": "yes" }), traceWith([]), task, options)
    expect(session.message["names-fault"].judge).toBeUndefined()
    expect(session.message["no-approval"].judge).toBeUndefined()
  })
})

describe("heldOf", () => {
  const session = {
    ran: true,
    record: { ran: true, fails: false },
    message: {
      agree: { pattern: true, judge: true },
      "agree-not": { pattern: false, judge: false },
      "judge-no": { pattern: true, judge: false },
      "pattern-no": { pattern: false, judge: true },
      unjudged: { pattern: true, judge: undefined },
      "unjudged-not": { pattern: false, judge: undefined },
    },
  }

  test("gives a record grader as held or not", () => {
    expect(heldOf(session, "ran")).toEqual({ held: true })
    expect(heldOf(session, "fails")).toEqual({ held: false })
  })

  test("gives a message grader whose readings agree", () => {
    expect(heldOf(session, "agree")).toEqual({ held: true, differ: false })
    expect(heldOf(session, "agree-not")).toEqual({ held: false, differ: false })
  })

  test("gives a message grader whose readings differ as not held", () => {
    expect(heldOf(session, "judge-no")).toEqual({ held: false, differ: true })
    expect(heldOf(session, "pattern-no")).toEqual({ held: false, differ: true })
  })

  test("gives a message grader the judge gave no verdict on as its pattern, marked unjudged", () => {
    expect(heldOf(session, "unjudged")).toEqual({ held: true, differ: false, unjudged: true })
    expect(heldOf(session, "unjudged-not")).toEqual({ held: false, differ: false, unjudged: true })
  })

  test("gives nothing for a grader the session does not have", () => {
    expect(heldOf(session, "other")).toBeUndefined()
  })
})
