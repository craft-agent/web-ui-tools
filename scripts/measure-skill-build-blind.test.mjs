import { describe, expect, test } from "bun:test"
import { blindOf, chosenOf } from "./measure-skill-build-blind.mjs"

const TASKS = [
  { id: "school", kind: "make", language: "en", request: "Make a school page.", page: "index.html", project: "school" },
  {
    id: "landing",
    kind: "change",
    language: "ja",
    request: "Change the page.",
    page: "index.html",
    project: "landing",
  },
]

/** A session that ran, kept its build and changed a file. */
const session = (task, arm, index, more = {}) => ({
  task,
  arm,
  index,
  ran: true,
  build: `${task}/${arm}-${index + 1}`,
  changed: ["index.html"],
  ...more,
})

const SESSIONS = TASKS.flatMap((task) =>
  [0, 1].flatMap((index) => ["full", "tools"].map((arm) => session(task.id, arm, index))),
)

/** A source of tokens that never repeats. */
const counter = () => {
  let count = 0
  return () => `t${String((count += 1)).padStart(15, "0")}`
}

describe("blindOf", () => {
  test("makes a pair of each task and index, with the ids of the key", () => {
    const { blind, key } = blindOf(TASKS, SESSIONS, { random: () => 0, token: counter() })
    expect(blind.pairs.map((pair) => pair.id)).toEqual(["p01", "p02", "p03", "p04"])
    expect(key.left).toEqual([])
    const starts = new Set(blind.pairs.filter((pair) => pair.task === "school").map((pair) => pair.start))
    expect(starts.size).toBe(1)
    for (const pair of blind.pairs) {
      expect(key.ids[pair.start]).toEqual({ task: pair.task, start: true })
      const arms = [key.ids[pair.a], key.ids[pair.b]].map((source) => source.arm).sort()
      expect(arms).toEqual(["full", "tools"])
      expect(key.ids[pair.a].index).toBe(key.ids[pair.b].index)
      expect(key.ids[pair.a].task).toBe(pair.task)
    }
    expect(Object.keys(key.ids)).toHaveLength(2 + 8)
  })

  test("follows the random source it is given", () => {
    const first = blindOf(TASKS, SESSIONS, { random: () => 0, token: counter() })
    const again = blindOf(TASKS, SESSIONS, { random: () => 0, token: counter() })
    expect(again).toEqual(first)
    expect(first.blind.pairs.map((pair) => key(first, pair.a).arm)).toEqual(["full", "full", "full", "full"])
    const swapped = blindOf(TASKS, SESSIONS, { random: (below) => below - 1, token: counter() })
    expect(swapped.blind.pairs.map((pair) => key(swapped, pair.a).arm)).toEqual(["tools", "tools", "tools", "tools"])
    expect(swapped.blind.pairs.map((pair) => key(swapped, pair.a).index + key(swapped, pair.a).task)).not.toEqual(
      first.blind.pairs.map((pair) => key(first, pair.a).index + key(first, pair.a).task),
    )
  })

  test("draws both arms as a and varies the order, with the real random source", () => {
    const arms = new Set()
    const orders = new Set()
    for (let run = 0; run < 60; run += 1) {
      const made = blindOf(TASKS, SESSIONS)
      for (const pair of made.blind.pairs) arms.add(key(made, pair.a).arm)
      orders.add(made.blind.pairs.map((pair) => `${pair.task}${key(made, pair.a).index}`).join())
    }
    expect([...arms].sort()).toEqual(["full", "tools"])
    expect(orders.size).toBeGreaterThan(1)
  })

  test("draws sixteen hexadecimal characters for each id", () => {
    const { key: made } = blindOf(TASKS, SESSIONS)
    for (const id of Object.keys(made.ids)) expect(id).toMatch(/^[0-9a-f]{16}$/)
  })

  test("does not repeat an id the token source gives twice", () => {
    const tokens = ["same", "same", "other"]
    const { key: made } = blindOf([TASKS[0]], [session("school", "full", 0), session("school", "tools", 0)], {
      random: () => 0,
      token: () => tokens.shift() ?? `more${Math.random()}`,
    })
    expect(Object.keys(made.ids)).toHaveLength(3)
  })

  test("holds nothing that names an arm, an index or a build in the blind part", () => {
    const text = JSON.stringify(blindOf(TASKS, SESSIONS).blind)
    expect(text).not.toContain("full")
    expect(text).not.toContain("tools")
    expect(text).not.toContain("builds")
    expect(text).not.toContain('index"')
  })

  test("leaves out a pair that cannot be made and says why", () => {
    const sessions = [
      session("school", "full", 0, { ran: false }),
      session("school", "tools", 0),
      session("school", "full", 1),
      session("school", "tools", 1, { changed: [] }),
      session("landing", "full", 0, { build: undefined }),
      session("landing", "tools", 0, { ran: false, changed: undefined }),
      session("landing", "full", 1),
    ]
    const { blind, key: made } = blindOf(TASKS, sessions)
    expect(blind.pairs).toEqual([])
    expect(made.left).toEqual([
      { task: "school", index: 0, why: "full did not run" },
      { task: "school", index: 1, why: "tools changed nothing" },
      { task: "landing", index: 0, why: "full kept no build; tools did not run" },
      { task: "landing", index: 1, why: "tools did not run" },
    ])
    expect(made.ids).toEqual({})
  })
})

describe("chosenOf", () => {
  test("turns each choice into an arm", () => {
    const made = blindOf(TASKS, SESSIONS)
    const [one, two, three] = made.blind.pairs
    const choices = {
      [one.id]: { choice: "a", note: "x", at: "2026-01-01T00:00:00.000Z" },
      [two.id]: { choice: "b", note: "", at: "2026-01-01T00:00:00.000Z" },
      [three.id]: { choice: "none", note: "same", at: "2026-01-01T00:00:00.000Z" },
    }
    const chosen = chosenOf(made.blind, made.key, choices)
    expect(chosen).toHaveLength(4)
    expect(chosen[0]).toEqual({
      pair: one.id,
      task: one.task,
      index: key(made, one.a).index,
      choice: key(made, one.a).arm,
      note: "x",
    })
    expect(chosen[1].choice).toBe(key(made, two.b).arm)
    expect(chosen[2]).toMatchObject({ choice: "none", note: "same" })
    expect(chosen[3]).toMatchObject({ choice: undefined, note: "" })
  })
})

/** The source an id names. */
function key(made, id) {
  return made.key.ids[id]
}
