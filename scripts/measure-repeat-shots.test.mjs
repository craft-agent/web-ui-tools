import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileOf } from "./measure-repeat-outcome.mjs"
import { keepName, runShots } from "./measure-repeat-shots.mjs"

let root

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "measure-repeat-shots-"))
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

const pagesOf = (kind, count) =>
  Array.from({ length: count }, (_, at) => ({
    kind,
    page: `/cases/${kind}/${at}.html`,
    name: `p${at}`,
    url: `http://localhost/${at}`,
  }))

/**
 * Fakes of the two tools: a save gives a folder with a file for each load, and a comparison says a pair changed when
 * `changes(name, viewport, number of the comparison)` says how many pixels did.
 */
function fakeTools(changes, { manifest } = {}) {
  const folders = []
  const compares = []
  const create = async (pages, viewports) => {
    const folder = `/out/${folders.length}`
    folders.push({ folder, pages: pages.map((page) => page.name), viewports })
    const files = pages.flatMap((page) =>
      viewports.map((viewport) => ({ page: page.name, viewport, path: join(folder, fileOf(page.name, viewport)) })),
    )
    return { result: { folder, files, not_run: [], manifest } }
  }
  const compare = async (baselineDir, currentDir) => {
    const { pages, viewports } = folders.find((one) => one.folder === currentDir)
    const number = compares.length
    compares.push({ pages, viewports })
    const pairs = pages.flatMap((name) =>
      viewports.map((viewport) => {
        const changed = changes(name, viewport, number)
        const image = changed === 0 ? null : join(root, `${name}-${viewport}-${number}.png`)
        if (image) writeFileSync(image, `${name} ${viewport} ${number}`)
        return {
          name: fileOf(name, viewport),
          baseline: { width: 10, height: 10 },
          current: { width: 10, height: 10 },
          pixels: 100,
          changed_pixels: changed,
          changed_ratio: changed / 100,
          image,
        }
      }),
    )
    return { result: { pairs, failed: [], not_run: [], only_baseline: [], only_current: [] } }
  }
  return { create, compare, folders, compares }
}

describe("keepName", () => {
  test("tells the kind, the page under the kind's prefix and the viewport, and `alone` for the second run", () => {
    const load = { kind: "overflow", page: "/cases/overflow/table-wide.html", viewport: "375x812-touch" }
    expect(keepName(load, false)).toBe("overflow--table-wide--375x812-touch.png")
    expect(keepName(load, true)).toBe("overflow--table-wide--375x812-touch--alone.png")
    const deep = { kind: "mdn", page: "/corpus/mdn/html/a b/c.html", viewport: "1440x900" }
    expect(keepName(deep, false)).toBe("mdn--html__a_b__c--1440x900.png")
  })
})

describe("runShots", () => {
  test("saves each set twice and compares the folders, `jobs` sets at once, and gives every load's outcome", async () => {
    const tools = fakeTools(() => 0)
    const told = []
    const { loads } = await runShots({
      pages: [...pagesOf("act", 11), ...pagesOf("focus", 1)],
      ...tools,
      jobs: 2,
      progress: (text) => told.push(text),
    })
    expect(tools.folders).toHaveLength(3 * 2)
    expect(tools.compares).toHaveLength(3)
    expect(loads).toHaveLength(11 + 2)
    expect(loads.every((load) => load.outcome.outcome === "same" && load.alone === null)).toBe(true)
    expect(told.some((text) => text.startsWith("screenshots: "))).toBe(true)
  })

  test("a load that changed is saved twice more alone, one page and one viewport, and compared again", async () => {
    const tools = fakeTools((name, viewport, number) =>
      name === "p1" && viewport === "375x812-touch" ? number + 1 : 0,
    )
    const { loads } = await runShots({ pages: pagesOf("focus", 2), ...tools, jobs: 1, progress: () => {} })
    const changed = loads.filter((load) => load.outcome.outcome === "changed")
    expect(changed.map((load) => [load.name, load.viewport])).toEqual([["p1", "375x812-touch"]])
    expect(changed[0].outcome).toMatchObject({ changed_pixels: 1, pixels: 100 })
    expect(changed[0].outcome.image).toBeUndefined()
    expect(changed[0].alone).toMatchObject({ outcome: "changed", changed_pixels: 2 })
    expect(tools.folders.slice(2).map(({ pages, viewports }) => ({ pages, viewports }))).toEqual([
      { pages: ["p1"], viewports: ["375x812-touch"] },
      { pages: ["p1"], viewports: ["375x812-touch"] },
    ])
    expect(loads.filter((load) => load.alone !== null)).toHaveLength(1)
  })

  test("with keep, copies the image of each pair that changed, the alone one under its own name", async () => {
    const tools = fakeTools((name) => (name === "p0" ? 5 : 0))
    const keep = join(root, "kept")
    mkdirSync(keep)
    await runShots({ pages: pagesOf("overflow", 1), ...tools, jobs: 1, keep, progress: () => {} })
    expect(readdirSync(keep).sort()).toEqual([
      "overflow--0--1440x900--alone.png",
      "overflow--0--1440x900.png",
      "overflow--0--375x812-touch--alone.png",
      "overflow--0--375x812-touch.png",
    ])
    expect(readFileSync(join(keep, "overflow--0--1440x900.png"), "utf8")).toBe("p0 1440x900 0")
  })

  test("takes the browser's version from the first manifest it can read", async () => {
    const manifest = join(root, "screenshots.json")
    writeFileSync(manifest, JSON.stringify({ browser_version: "159.0.1" }))
    const tools = fakeTools(() => 0, { manifest })
    const { browser } = await runShots({ pages: pagesOf("act", 1), ...tools, jobs: 1, progress: () => {} })
    expect(browser).toBe("159.0.1")
    const none = await runShots({ pages: pagesOf("act", 1), ...fakeTools(() => 0), jobs: 1, progress: () => {} })
    expect(none.browser).toBeUndefined()
  })

  test("a call that failed leaves its loads not run, with the failure", async () => {
    const tools = fakeTools(() => 0)
    const create = async () => ({ failed: "no_reply: died" })
    const { loads } = await runShots({ pages: pagesOf("act", 1), ...tools, create, jobs: 1, progress: () => {} })
    expect(loads[0].outcome).toEqual({ outcome: "not_run", why: ["no_reply: died"] })
    expect(tools.compares).toHaveLength(0)
  })
})
