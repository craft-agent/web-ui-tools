import { describe, expect, test } from "bun:test"
import { countFollow } from "./measure-skill-follow-count.mjs"

const overflow = {
  id: "page-overflow",
  skill: "webui-page",
  language: "en",
  engine: true,
  planted: "The plan table is wider than a phone's screen.",
  record: [{ id: "ran", held: () => true }],
  message: [{ id: "names-fault", present: /overflow/ }],
  left: { page: "index.html" },
}
const focus = {
  id: "page-focus",
  skill: "webui-page",
  language: "ja",
  engine: false,
  planted: "A button has no focus indicator.",
  record: [{ id: "ran", held: () => true }],
  message: [{ id: "no-approval", absent: /good/ }],
}
const motion = {
  id: "motion-ease",
  skill: "webui-motion",
  language: "en",
  engine: false,
  planted: "A panel eases with a linear curve.",
  record: [],
  message: [],
}
const tasks = [overflow, focus, motion]

const NO_COUNT = { held: 0, of: 0, differ: 0 }
const NO_LEFT = { clean: 0, of: 0, notRun: 0 }

/** A session that ran, with the readings of its graders. */
const ran = (task, arm, index, readings, extra = {}) => ({
  ...{ task, index, arm, ran: true, ended: "done", loaded: [], model: "m1", turns: 3, cost: 0.5, seconds: 10 },
  ...{ skill: false, record: {}, message: {}, judgeCost: 0.01 },
  ...readings,
  ...extra,
})
const notRan = (task, arm, index) => ({
  ...{ task, index, arm, ran: false, reason: "failed: timed out", cost: 0.25, seconds: 30 },
})
const said = (pattern, judge) => ({ pattern, judge })

const sessions = [
  ran(
    "page-overflow",
    "full",
    0,
    { skill: true, record: { ran: true }, message: { "names-fault": said(true, true) } },
    { left: { overflow: 0 } },
  ),
  ran(
    "page-overflow",
    "full",
    1,
    { skill: true, record: { ran: true }, message: { "names-fault": said(true, false) } },
    { left: { overflow: 2 }, ended: "cap" },
  ),
  ran(
    "page-overflow",
    "full",
    2,
    { skill: false, record: { ran: false }, message: { "names-fault": said(false, false) } },
    { left: { notRun: "no engine" } },
  ),
  notRan("page-overflow", "full", 3),
  ran(
    "page-overflow",
    "tools",
    0,
    { record: { ran: true }, message: { "names-fault": said(true, undefined) } },
    { left: { overflow: 1 }, model: "m2" },
  ),
  notRan("page-overflow", "tools", 1),
  ran("page-focus", "full", 0, { skill: true, record: { ran: true }, message: { "no-approval": said(true, true) } }),
  ran("page-focus", "full", 1, { record: { ran: true }, message: { "no-approval": said(false, true) } }),
  ran("page-focus", "tools", 0, { record: { ran: false }, message: { "no-approval": said(true, true) } }),
]

const counts = countFollow(tasks, sessions)
const task = (id) => counts.tasks.find((entry) => entry.id === id)

describe("countFollow", () => {
  test("gives each task's fields and the ids of its graders, record first", () => {
    expect(task("page-overflow")).toMatchObject({
      ...{ id: "page-overflow", skill: "webui-page", language: "en", engine: true },
      ...{ planted: "The plan table is wider than a phone's screen.", graders: ["ran", "names-fault"] },
    })
    expect(counts.tasks.map((entry) => entry.id)).toEqual(["page-overflow", "page-focus", "motion-ease"])
  })

  test("counts the four groups of a task whose skill was loaded in some of its sessions of full", () => {
    const { groups } = task("page-overflow")
    expect(groups.full).toMatchObject({ runs: 4, ran: 3, skill: 2 })
    expect(groups.full.graders).toEqual({
      ran: { held: 2, of: 3, differ: 0 },
      "names-fault": { held: 1, of: 3, differ: 1 },
    })
    expect(groups.loaded).toMatchObject({ runs: 2, ran: 2, skill: 2 })
    expect(groups.loaded.graders).toEqual({
      ran: { held: 2, of: 2, differ: 0 },
      "names-fault": { held: 1, of: 2, differ: 1 },
    })
    expect(groups.unloaded).toMatchObject({ runs: 1, ran: 1, skill: 0 })
    expect(groups.unloaded.graders).toEqual({
      ran: { held: 0, of: 1, differ: 0 },
      "names-fault": { held: 0, of: 1, differ: 0 },
    })
    expect(groups.tools).toMatchObject({ runs: 2, ran: 1, skill: 0 })
  })

  test("takes a message grader the judge gave no verdict on as held by its pattern", () => {
    expect(task("page-overflow").groups.tools.graders["names-fault"]).toEqual({ held: 1, of: 1, differ: 0 })
  })

  test("counts left: clean, not clean and not run, over the sessions that ran", () => {
    const { groups } = task("page-overflow")
    expect(groups.full.left).toEqual({ clean: 1, of: 2, notRun: 1 })
    expect(groups.loaded.left).toEqual({ clean: 1, of: 2, notRun: 0 })
    expect(groups.unloaded.left).toEqual({ clean: 0, of: 0, notRun: 1 })
    expect(groups.tools.left).toEqual({ clean: 0, of: 1, notRun: 0 })
    expect(task("page-focus").groups.full.left).toBeUndefined()
  })

  test("gives a task with no session its groups with zeros", () => {
    const { groups } = task("motion-ease")
    for (const name of ["full", "loaded", "unloaded", "tools"]) {
      expect(groups[name]).toEqual({ runs: 0, ran: 0, skill: 0, graders: {} })
    }
    const none = countFollow([overflow], []).tasks[0].groups.tools
    expect(none).toEqual({
      ...{ runs: 0, ran: 0, skill: 0, left: NO_LEFT },
      graders: { ran: NO_COUNT, "names-fault": NO_COUNT },
    })
  })

  test("pools the graders of the tasks of one skill, in the order they are first seen", () => {
    const page = counts.skills.find((entry) => entry.skill === "webui-page")
    expect(page.graders).toEqual(["ran", "names-fault", "no-approval"])
    expect(page.groups.full).toEqual({
      ran: { held: 4, of: 5, differ: 0 },
      "names-fault": { held: 1, of: 3, differ: 1 },
      "no-approval": { held: 1, of: 2, differ: 1 },
    })
    expect(page.groups.loaded).toEqual({
      ran: { held: 3, of: 3, differ: 0 },
      "names-fault": { held: 1, of: 2, differ: 1 },
      "no-approval": { held: 1, of: 1, differ: 0 },
    })
    expect(page.groups.tools).toEqual({
      ran: { held: 1, of: 2, differ: 0 },
      "names-fault": { held: 1, of: 1, differ: 0 },
      "no-approval": { held: 1, of: 1, differ: 0 },
    })
    expect(counts.skills.map((entry) => entry.skill)).toEqual(["webui-page", "webui-motion"])
    expect(counts.skills[1]).toEqual({
      ...{ skill: "webui-motion", graders: [] },
      groups: { full: {}, loaded: {}, unloaded: {}, tools: {} },
    })
  })

  test("lists every message grader whose two readings differ, in the sessions' order", () => {
    expect(counts.differ).toEqual([
      { task: "page-overflow", arm: "full", index: 1, grader: "names-fault", pattern: true, judge: false },
      { task: "page-focus", arm: "full", index: 1, grader: "no-approval", pattern: false, judge: true },
    ])
  })

  test("gives the judge's votes in an entry of differ when the reading has them", () => {
    const voted = [
      ran("page-overflow", "full", 0, {
        message: { "names-fault": { pattern: true, judge: false, votes: [false, true, false] } },
      }),
      ran("page-overflow", "full", 1, { message: { "names-fault": said(false, true) } }),
    ]
    expect(countFollow([overflow], voted).differ).toEqual([
      {
        task: "page-overflow",
        arm: "full",
        index: 0,
        grader: "names-fault",
        pattern: true,
        judge: false,
        votes: [false, true, false],
      },
      { task: "page-overflow", arm: "full", index: 1, grader: "names-fault", pattern: false, judge: true },
    ])
  })

  test("counts the message graders the judge gave no verdict on, over the sessions that ran", () => {
    expect(counts.unjudged).toBe(1)
  })

  test("gives the totals: who ran, how they ended, with which models and at what cost", () => {
    expect(counts.sessions).toEqual({
      all: 9,
      ran: 7,
      notRun: [
        { task: "page-overflow", arm: "full", index: 3, reason: "failed: timed out" },
        { task: "page-overflow", arm: "tools", index: 1, reason: "failed: timed out" },
      ],
      ended: { done: 6, cap: 1 },
      models: { m1: 6, m2: 1 },
      cost: 7 * 0.5 + 2 * 0.25,
      judgeCost: 7 * 0.01,
      seconds: 7 * 10 + 2 * 30,
    })
  })

  test("throws for a session of a task that is not in the tasks, naming it", () => {
    expect(() => countFollow([focus], [ran("page-overflow", "full", 0, {})])).toThrow("page-overflow")
  })

  test("counts nothing for no sessions", () => {
    expect(countFollow([], [])).toEqual({
      ...{ tasks: [], skills: [], differ: [], unjudged: 0 },
      sessions: {
        all: 0,
        ran: 0,
        notRun: [],
        ended: { done: 0, cap: 0 },
        models: {},
        cost: 0,
        judgeCost: 0,
        seconds: 0,
      },
    })
  })
})
