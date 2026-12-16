import { describe, expect, test } from "bun:test"
import { NO_TRACE, READINGS_DIFFER, sessionOf } from "./measure-skill-load-session.mjs"

const SKILLS = ["webui-image", "webui-page"]
const OPTIONS = { plugin: "web-ui-tools", skills: SKILLS }
/** A run whose graders say that these skills were loaded. */
const runWith = (graded, more = {}) => ({
  case: "page-for-en-1",
  index: 1,
  error: null,
  turns: 4,
  cost: 0.13,
  seconds: 5,
  graders: Object.fromEntries(SKILLS.map((skill) => [`loads-${skill}`, graded.includes(skill)])),
  ...more,
})
/** A trace whose calls are these `Skill` calls, one to a turn. */
const traceWith = (skills, more = {}) => ({
  model: "claude-opus-5-5",
  calls: skills.map((skill, at) => ({ turn: at + 1, tool: "Skill", skill })),
  ended: "success",
  ...more,
})

describe("sessionOf", () => {
  test("gives a session that ran, with what it loaded and when", () => {
    const trace = traceWith(["verify", "web-ui-tools:webui-page"])
    expect(sessionOf(runWith(["webui-page"]), trace, OPTIONS)).toEqual({
      request: "page-for-en-1",
      index: 1,
      model: "claude-opus-5-5",
      turns: 4,
      cost: 0.13,
      seconds: 5,
      ran: true,
      ended: "done",
      loaded: ["webui-page"],
      others: ["verify"],
      firstTurn: 2,
    })
  })

  test("takes a run that reached its cap of turns as one that ran", () => {
    const run = runWith([], { error: "exit 1: Reached maximum number of turns (3)" })
    const session = sessionOf(run, traceWith([]), OPTIONS)
    expect(session).toMatchObject({ ran: true, ended: "cap", loaded: [], others: [] })
    expect(session.firstTurn).toBeUndefined()
  })

  test("names a skill once, in the order of the first loads, by its own name or under the plugin's", () => {
    const trace = traceWith(["webui-page", "web-ui-tools:webui-image", "web-ui-tools:webui-page", "verify", "verify"])
    const session = sessionOf(runWith(["webui-image", "webui-page"]), trace, OPTIONS)
    expect(session).toMatchObject({
      ran: true,
      loaded: ["webui-page", "webui-image"],
      others: ["verify"],
      firstTurn: 1,
    })
  })

  test("takes a skill of the same name under another plugin as another skill", () => {
    const session = sessionOf(runWith([]), traceWith(["other:webui-page"]), OPTIONS)
    expect(session).toMatchObject({ ran: true, loaded: [], others: ["other:webui-page"] })
  })

  test("does not run a session whose run failed, and keeps the first line of why", () => {
    const run = runWith(["webui-page"], { error: "timed out after 300s\nmore" })
    const session = sessionOf(run, traceWith(["webui-page"]), OPTIONS)
    expect(session).toMatchObject({ ran: false, reason: "failed: timed out after 300s", cost: 0.13 })
    expect(session.loaded).toBeUndefined()
  })

  test("does not run a session that has no trace", () => {
    const session = sessionOf(runWith(["webui-page"]), undefined, OPTIONS)
    expect(session).toMatchObject({ ran: false, reason: NO_TRACE })
    expect(session.model).toBeUndefined()
  })

  test("does not run a session whose graders and trace name different skills, and keeps both readings", () => {
    const more = sessionOf(runWith(["webui-page"]), traceWith(["webui-page", "webui-image"]), OPTIONS)
    expect(more).toMatchObject({ ran: false, reason: READINGS_DIFFER, loaded: ["webui-page", "webui-image"] })
    expect(more.graded).toEqual(["webui-page"])
    const fewer = sessionOf(runWith(["webui-page"]), traceWith([]), OPTIONS)
    expect(fewer).toMatchObject({ ran: false, reason: READINGS_DIFFER, loaded: [], graded: ["webui-page"] })
  })

  test("leaves a call that was refused out of what was loaded", () => {
    const trace = traceWith(["webui-page"])
    trace.calls[0].failed = true
    expect(sessionOf(runWith([]), trace, OPTIONS)).toMatchObject({ ran: true, loaded: [] })
    expect(sessionOf(runWith(["webui-page"]), trace, OPTIONS)).toMatchObject({ ran: false, reason: READINGS_DIFFER })
  })
})
