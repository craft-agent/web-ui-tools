import { describe, expect, test } from "bun:test"
import { fileOf, outcomeOf } from "./measure-repeat-outcome.mjs"

const load = { name: "p3", viewport: "375x812-touch" }
const file = fileOf(load.name, load.viewport)
const saved = (...loads) => ({
  result: {
    folder: "/out/screenshots/1",
    files: loads.map(({ name, viewport }) => ({
      page: name,
      viewport,
      path: `/out/screenshots/1/${fileOf(name, viewport)}`,
    })),
    not_run: [],
  },
})
const compared = (extra = {}) => ({
  result: { pairs: [], failed: [], not_run: [], only_baseline: [], only_current: [], ...extra },
})
const pair = (changed) => ({
  name: file,
  baseline: { width: 375, height: 800 },
  current: { width: 375, height: 802 },
  pixels: 300_750,
  changed_pixels: changed,
  changed_ratio: changed / 300_750,
  image: changed === 0 ? null : "/out/comparisons/1/x.png",
})

describe("fileOf", () => {
  test("names a load as the tool names its file", () => {
    expect(file).toBe("p3-375x812-touch-light.png")
  })
})

describe("outcomeOf", () => {
  test("same when the pair has no changed pixel", () => {
    const set = { first: saved(load), second: saved(load), compared: compared({ pairs: [pair(0)] }) }
    expect(outcomeOf(load, set)).toEqual({ outcome: "same" })
  })

  test("changed with the changed pixels, the pixels, the ratio, both sizes and the image", () => {
    const set = { first: saved(load), second: saved(load), compared: compared({ pairs: [pair(12)] }) }
    expect(outcomeOf(load, set)).toEqual({
      outcome: "changed",
      changed_pixels: 12,
      pixels: 300_750,
      changed_ratio: 12 / 300_750,
      baseline: { width: 375, height: 800 },
      current: { width: 375, height: 802 },
      image: "/out/comparisons/1/x.png",
    })
  })

  test("once when only one save holds a file, and the comparison is not looked at", () => {
    const empty = saved()
    expect(outcomeOf(load, { first: saved(load), second: empty, compared: null })).toEqual({
      outcome: "once",
      in: "first",
    })
    expect(outcomeOf(load, { first: empty, second: saved(load), compared: null })).toEqual({
      outcome: "once",
      in: "second",
    })
  })

  test("failed with the reason of a pair that could not be compared, with its side, and of a comparison that failed", () => {
    const base = { first: saved(load), second: saved(load) }
    const failedPair = compared({ failed: [{ name: file, reason: "damaged", side: "current" }] })
    expect(outcomeOf(load, { ...base, compared: failedPair })).toEqual({ outcome: "failed", why: "damaged (current)" })
    const wholly = { failed: "too_large" }
    expect(outcomeOf(load, { ...base, compared: wholly })).toEqual({ outcome: "failed", why: "too_large" })
    const unreached = compared({ not_run: [{ name: file, reason: "time_limit" }] })
    expect(outcomeOf(load, { ...base, compared: unreached }).why).toBe("not reached: time_limit")
    expect(outcomeOf(load, { ...base, compared: compared() }).why).toBe("the comparison lists it nowhere")
    expect(outcomeOf(load, { ...base, compared: null }).why).toBe("the folders were not compared")
  })

  test("not run with the reasons both saves gave, each once, and with the failure of a call", () => {
    const refused = (reason, detail) => ({
      result: {
        folder: null,
        files: [],
        not_run: [
          { page: "p3", viewport: "375x812-touch", reason, ...(detail && { detail }) },
          { page: "p9", viewport: "375x812-touch", reason: "time_limit" },
        ],
      },
    })
    const set = { first: refused("load_failed", "boom"), second: refused("load_failed", "boom"), compared: null }
    expect(outcomeOf(load, set)).toEqual({ outcome: "not_run", why: ["load_failed: boom"] })
    const mixed = { first: refused("redirect_blocked"), second: { failed: "no_reply: died" }, compared: null }
    expect(outcomeOf(load, mixed)).toEqual({ outcome: "not_run", why: ["redirect_blocked", "no_reply: died"] })
    const silent = { first: saved(), second: saved(), compared: null }
    expect(outcomeOf(load, silent)).toEqual({ outcome: "not_run", why: ["no reason given"] })
  })
})
