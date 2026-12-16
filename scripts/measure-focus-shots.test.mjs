import { describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { MARGIN, cropOf, shotName, slugOf, wantsShots, writeShots } from "./measure-focus-shots.mjs"

/** The size of the viewport the crops are cut to. */
const VIEWPORT = { width: 1440, height: 900 }

describe("slugOf", () => {
  test("makes every run of other characters one dash and cuts to 80", () => {
    expect(slugOf("/corpus/govuk/tests/a b__c.html")).toBe("-corpus-govuk-tests-a-b-c-html")
    expect(slugOf(`/${"x".repeat(200)}`)).toHaveLength(80)
  })
})

describe("wantsShots", () => {
  test("wants the stops that were missed, reported with no fault or faint", () => {
    for (const outcome of ["missed", "reported", "apart: faint"])
      expect(wantsShots({ outcome, label: null })).toBe(true)
    for (const outcome of ["found", "clean", "apart: unstable", "not_run"])
      expect(wantsShots({ outcome, label: null })).toBe(false)
  })

  test("wants a stop whose label and verdict differ, whatever its outcome", () => {
    expect(wantsShots({ outcome: "found", label: true, oracle: "nothing" })).toBe(true)
    expect(wantsShots({ outcome: "clean", label: false, oracle: "shows" })).toBe(true)
    expect(wantsShots({ outcome: "clean", label: true, oracle: "shows" })).toBe(false)
  })
})

describe("cropOf", () => {
  test("is the rectangle of the stop grown by the margin on every side", () => {
    const stop = { rect: [100, 200, 50, 20], box: null }
    expect(cropOf(stop, VIEWPORT)).toEqual([100 - MARGIN, 200 - MARGIN, 50 + 2 * MARGIN, 20 + 2 * MARGIN])
  })

  test("is the union of the rectangle and the box, cut to the viewport", () => {
    const stop = { rect: [10, 10, 30, 10], box: [0, 5, 400, 1000] }
    expect(cropOf(stop, VIEWPORT)).toEqual([0, 0, 440, 900])
    expect(cropOf({ rect: [1400, 880, 100, 100], box: null }, VIEWPORT)).toEqual([1360, 840, 80, 60])
  })

  test("is the whole viewport when nothing of the viewport is left", () => {
    expect(cropOf({ rect: [3000, 3000, 10, 10], box: null }, VIEWPORT)).toEqual([0, 0, 1440, 900])
  })
})

describe("shotName", () => {
  test("names kind, page, viewport, stop and image", () => {
    const load = { kind: "govuk", page: "/corpus/govuk/t.html", viewport: "375x812-touch" }
    expect(shotName(load, { index: 3 }, "after")).toBe("govuk--corpus-govuk-t-html-375x812-touch-s3-after.png")
  })
})

describe("writeShots", () => {
  const stops = [
    { index: 0, outcome: "found", label: null, rect: [0, 0, 10, 10], box: null },
    { index: 1, outcome: "missed", label: null, rect: [0, 0, 10, 10], box: null },
    { index: 2, outcome: "reported", label: null, rect: [0, 0, 10, 10], box: null },
  ]
  const load = { kind: "mdn", page: "/p.html", viewport: "1440x900", stops }
  const image = (name) => Buffer.from(name)
  const differ = { crop: async (buffer, rectangle) => Buffer.from(`${buffer}:${rectangle}`) }

  test("writes the crops of the stops that want them, the before only when there was one", async () => {
    const directory = join(mkdtempSync(join(tmpdir(), "measure-focus-shots-")), "made")
    try {
      const images = [
        { focused: image("f0"), after: image("a0"), before: null },
        { focused: image("f1"), after: image("a1"), before: null },
        { focused: image("f2"), after: image("a2"), before: image("b2") },
      ]
      expect(await writeShots(directory, differ, load, images, VIEWPORT)).toBe(5)
      expect(readdirSync(directory).sort()).toEqual([
        "mdn--p-html-1440x900-s1-after.png",
        "mdn--p-html-1440x900-s1-focused.png",
        "mdn--p-html-1440x900-s2-after.png",
        "mdn--p-html-1440x900-s2-before.png",
        "mdn--p-html-1440x900-s2-focused.png",
      ])
      expect(readFileSync(join(directory, "mdn--p-html-1440x900-s2-before.png"), "utf8")).toBe("b2:0,0,50,50")
    } finally {
      rmSync(join(directory, ".."), { recursive: true, force: true })
    }
  })

  test("makes no directory when no stop wants a crop", async () => {
    const directory = join(tmpdir(), `measure-focus-none-${process.pid}`)
    const only = { ...load, stops: [stops[0]] }
    expect(await writeShots(directory, differ, only, [null], VIEWPORT)).toBe(0)
    expect(existsSync(directory)).toBe(false)
  })
})
