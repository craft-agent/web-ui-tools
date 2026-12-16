import { describe, expect, test } from "bun:test"
import { countLoads } from "./measure-skill-load-count.mjs"

const SKILLS = ["webui-page", "webui-motion", "webui-image"]
const forRequest = (id, skill, language, source) => ({
  id,
  skill,
  kind: "for",
  language,
  source,
  request: `text ${id}`,
})
const nearRequest = (id, skill, needs, language, source) => ({
  ...{ id, skill, kind: "near", needs, language, source },
  ...{ request: `text ${id}`, why: "because" },
})
const ran = (request, index, loaded, extra = {}) => ({
  ...{ request, index, ran: true, ended: "cap", loaded, others: [], firstTurn: loaded.length > 0 ? 1 : undefined },
  ...{ model: "m1", turns: 3, cost: 0.5, seconds: 10 },
  ...extra,
})
const notRan = (request, index) => ({
  request,
  index,
  ran: false,
  reason: "failed: timed out",
  cost: 0.25,
  seconds: 30,
})

const requests = [
  forRequest("page-for-ja-1", "webui-page", "ja", "blind"),
  forRequest("page-for-en-1", "webui-page", "en", "description"),
  forRequest("motion-for-en-1", "webui-motion", "en", "blind"),
  nearRequest("page-near-en-1", "webui-page", "webui-motion", "en", "blind"),
  nearRequest("page-near-ja-1", "webui-page", "none", "ja", "person"),
  nearRequest("motion-near-en-1", "webui-motion", "none", "en", "blind"),
  forRequest("unused-for-en-1", "webui-motion", "en", "blind"),
]
const sessions = [
  ran("page-for-ja-1", 0, ["webui-image"], { others: ["verify"], firstTurn: 2 }),
  ran("page-for-ja-1", 1, []),
  ran("page-for-ja-1", 2, ["webui-page", "webui-image"], { ended: "done", model: "m2" }),
  ran("page-for-en-1", 0, ["webui-page"]),
  ran("page-for-en-1", 1, ["webui-page"]),
  notRan("page-for-en-1", 2),
  ran("motion-for-en-1", 0, ["webui-motion"]),
  ran("motion-for-en-1", 1, ["webui-motion"]),
  ran("motion-for-en-1", 2, []),
  ran("page-near-en-1", 0, ["webui-page", "webui-motion"], { others: ["verify"] }),
  ran("page-near-en-1", 1, ["webui-motion"]),
  ran("page-near-en-1", 2, []),
  ran("page-near-ja-1", 0, []),
  ran("page-near-ja-1", 1, ["webui-image"]),
  notRan("page-near-ja-1", 2),
  ran("motion-near-en-1", 0, []),
  ran("motion-near-en-1", 1, []),
  ran("motion-near-en-1", 2, []),
  ran("nobody-1", 0, ["webui-page"]),
]

const counts = countLoads(requests, sessions, SKILLS)
const byId = (id) => counts.requests.find((entry) => entry.id === id)

describe("countLoads: requests", () => {
  test("lists the requests that have sessions, in their order", () => {
    expect(counts.requests.map((entry) => entry.id)).toEqual([
      ...["page-for-ja-1", "page-for-en-1", "motion-for-en-1"],
      ...["page-near-en-1", "page-near-ja-1", "motion-near-en-1"],
    ])
  })

  test("counts a request a skill is for", () => {
    expect(byId("page-for-ja-1")).toEqual({
      ...forRequest("page-for-ja-1", "webui-page", "ja", "blind"),
      ...{ runs: 3, ran: 3, loaded: 1, needed: undefined, any: 2, wrong: true },
      instead: { "webui-image": 1, nothing: 1 },
    })
  })

  test("counts a near miss that needs a skill", () => {
    expect(byId("page-near-en-1")).toEqual({
      ...nearRequest("page-near-en-1", "webui-page", "webui-motion", "en", "blind"),
      ...{ runs: 3, ran: 3, loaded: 1, needed: 2, any: 2, wrong: false },
    })
  })

  test("counts a near miss that needs none", () => {
    expect(byId("page-near-ja-1")).toEqual({
      ...nearRequest("page-near-ja-1", "webui-page", "none", "ja", "person"),
      ...{ runs: 3, ran: 2, loaded: 0, needed: undefined, any: 1, wrong: false },
    })
  })

  test("leaves instead empty when every run loaded the skill", () => {
    const all = countLoads(requests, [ran("page-for-en-1", 0, ["webui-page"])], SKILLS)
    expect(all.requests[0].instead).toEqual({})
  })
})

describe("countLoads: wrong", () => {
  const wrongOf = (request, list) => countLoads([request], list, SKILLS).requests[0].wrong
  const one = forRequest("r", "webui-page", "en", "blind")
  const near = nearRequest("n", "webui-page", "none", "en", "blind")
  const sessionsOf = (id, loads) => loads.map((loaded, at) => ran(id, at, loaded))
  const yes = ["webui-page"]

  test("a request a skill is for, at its edges", () => {
    expect(wrongOf(one, sessionsOf("r", [yes, [], []]))).toBe(true)
    expect(wrongOf(one, sessionsOf("r", [yes, yes, []]))).toBe(false)
    expect(wrongOf(one, sessionsOf("r", [yes, []]))).toBe(false)
  })

  test("a near miss, at its edges", () => {
    expect(wrongOf(near, sessionsOf("n", [yes, [], []]))).toBe(false)
    expect(wrongOf(near, sessionsOf("n", [yes, yes, []]))).toBe(true)
    expect(wrongOf(near, sessionsOf("n", [yes, []]))).toBe(false)
  })

  test("is none when no session ran", () => {
    expect(wrongOf(one, [notRan("r", 0)])).toBeUndefined()
  })
})

describe("countLoads: skills", () => {
  test("sums a skill with requests of both kinds", () => {
    expect(counts.skills[0]).toEqual({
      skill: "webui-page",
      for: {
        requests: 2,
        ran: 5,
        loaded: 3,
        language: { en: { ran: 2, loaded: 2 }, ja: { ran: 3, loaded: 1 } },
        source: {
          description: { ran: 2, loaded: 2 },
          blind: { ran: 3, loaded: 1 },
          person: { ran: 0, loaded: 0 },
        },
      },
      near: {
        requests: 2,
        ran: 5,
        loaded: 1,
        another: { requests: 1, ran: 3, needed: 2 },
        none: { requests: 1, ran: 2, quiet: 1 },
      },
    })
  })

  test("sums the other skill", () => {
    const motion = counts.skills[1]
    expect(motion.skill).toBe("webui-motion")
    expect(motion.for).toMatchObject({ requests: 1, ran: 3, loaded: 2 })
    expect(motion.near).toMatchObject({
      ...{ requests: 1, ran: 3, loaded: 0 },
      ...{ another: { requests: 0, ran: 0, needed: 0 }, none: { requests: 1, ran: 3, quiet: 3 } },
    })
  })

  test("gives zeros for a skill with no request", () => {
    expect(counts.skills[2]).toEqual({
      skill: "webui-image",
      for: {
        requests: 0,
        ran: 0,
        loaded: 0,
        language: { en: { ran: 0, loaded: 0 }, ja: { ran: 0, loaded: 0 } },
        source: { description: { ran: 0, loaded: 0 }, blind: { ran: 0, loaded: 0 }, person: { ran: 0, loaded: 0 } },
      },
      near: {
        requests: 0,
        ran: 0,
        loaded: 0,
        another: { requests: 0, ran: 0, needed: 0 },
        none: { requests: 0, ran: 0, quiet: 0 },
      },
    })
  })
})

describe("countLoads: sessions", () => {
  test("counts the sessions and ignores one of an unknown request", () => {
    expect(counts.sessions).toEqual({
      all: 18,
      ran: 16,
      notRun: [
        { request: "page-for-en-1", index: 2, reason: "failed: timed out" },
        { request: "page-near-ja-1", index: 2, reason: "failed: timed out" },
      ],
      ended: { done: 1, cap: 15 },
      firstTurn: { 1: 8, 2: 1, none: 7 },
      others: { verify: 2 },
      models: { m1: 15, m2: 1 },
      cost: 16 * 0.5 + 2 * 0.25,
      // 16 sessions ran at 0.5 and 10 seconds; 2 did not at 0.25 and 30 seconds.
      seconds: 16 * 10 + 2 * 30,
    })
  })

  test("takes a missing cost, seconds and model as nothing", () => {
    const bare = { request: "r", index: 0, ran: true, ended: "done", loaded: [], others: [] }
    const result = countLoads([forRequest("r", "webui-page", "en", "blind")], [bare], SKILLS)
    expect(result.sessions).toMatchObject({ models: {}, cost: 0, seconds: 0, firstTurn: { none: 1 } })
  })
})
