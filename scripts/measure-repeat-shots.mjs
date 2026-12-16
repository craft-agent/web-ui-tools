import { copyFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { SHOT, outcomeOf } from "./measure-repeat-outcome.mjs"
import { PAGE_ENDING, PREFIXES, groupByViewports, sentOf } from "./measure-repeat-pages.mjs"
import { pool } from "./measure-shared.mjs"

/** How many pages one save holds at most. */
const SAVE_PAGES = 10
/** The characters a kept file's name may hold; any run of others becomes `_`. */
const UNSAFE = /[^A-Za-z0-9._-]+/g
/** The slashes a page's path may start with when it has no prefix to lose. */
const LEADING_SLASHES = /^\/+/
/** What a kept file's name puts between its kind, its page and its viewport. */
const JOINT = "--"
/** What the name of an image kept from a pair saved alone ends in, before `.png`. */
const ALONE = "alone"

/** The name an image is kept under: its kind, the page's path under the kind's prefix and the viewport, and `alone` when it is of the pair saved alone. */
export function keepName(load, alone) {
  const path = load.page.startsWith(PREFIXES[load.kind]) ? load.page.slice(PREFIXES[load.kind].length) : load.page
  const bare = path.replace(LEADING_SLASHES, "")
  const page = (bare.endsWith(PAGE_ENDING) ? bare.slice(0, -PAGE_ENDING.length) : bare)
    .split("/")
    .join("__")
    .replace(UNSAFE, "_")
  return [load.kind, page, load.viewport, ...(alone ? [ALONE] : [])].join(JOINT).replace(UNSAFE, "_") + ".png"
}

/** The version of the browser a save's manifest gives, or nothing when the save has none or it cannot be read. */
function browserOf(taken) {
  const path = taken.result?.manifest
  if (typeof path !== "string") return undefined
  try {
    return JSON.parse(readFileSync(path, "utf8")).browser_version
  } catch {
    return undefined
  }
}

/**
 * Saves the pages at the viewports twice and compares the two folders at a threshold of 0, when both saves made one:
 * `{ first, second, compared }`, each as `create(pages, viewports)` and `compare(baselineDir, currentDir)` gave it.
 */
async function shootSet(pages, viewports, { create, compare }) {
  const sent = pages.map(sentOf)
  const first = await create(sent, viewports)
  const second = await create(sent, viewports)
  const [baseline, current] = [first, second].map((taken) => taken.result?.folder ?? null)
  const compared = baseline !== null && current !== null ? await compare(baseline, current) : null
  return { first, second, compared }
}

/** The loads of a set: each page at each viewport. */
const loadsOfSet = (pages, viewports) =>
  pages.flatMap((page) =>
    viewports.map((viewport) => ({ kind: page.kind, page: page.page, name: page.name, viewport })),
  )

/**
 * The outcome of a load from a set, without the path of its image; with `keep`, the image of a pair that changed is
 * copied there first.
 */
function settle(load, set, { keep, alone }) {
  const { image, ...outcome } = outcomeOf(load, set)
  if (keep !== undefined && typeof image === "string") copyFileSync(image, join(keep, keepName(load, alone)))
  return outcome
}

/**
 * Saves every page twice and compares the two folders, the pages of one set of viewports in sets of ten and `jobs`
 * sets at once. Then saves each load that changed twice more, alone: one page and one viewport to a set, one set at a
 * time. `create(pages, viewports)` and `compare(baselineDir, currentDir)` make the calls, each giving `{ result }` or
 * `{ failed }`. With `keep`, the image of each pair that changed is copied to that directory. Gives `{ loads, browser }`:
 * a record `{ kind, page, name, viewport, outcome, alone }` for each load, `alone` being none for a load that did not
 * change, and the version of the browser the first manifest gave. `progress(text)` tells how far the run is.
 */
export async function runShots({ pages, create, compare, jobs, keep, progress }) {
  const calls = { create, compare }
  const sets = groupByViewports(pages).flatMap((group) =>
    Array.from({ length: Math.ceil(group.pages.length / SAVE_PAGES) }, (_, at) => ({
      pages: group.pages.slice(at * SAVE_PAGES, (at + 1) * SAVE_PAGES),
      viewports: group.viewports,
    })),
  )
  let browser
  let done = 0
  const taken = await pool(sets, jobs, async (one) => {
    const set = await shootSet(one.pages, one.viewports, calls)
    browser ??= browserOf(set.first) ?? browserOf(set.second)
    done += one.pages.length
    progress(`screenshots: ${done} of ${pages.length} pages`)
    return loadsOfSet(one.pages, one.viewports).map((load) => ({
      ...load,
      outcome: settle(load, set, { keep, alone: false }),
      alone: null,
    }))
  })
  const loads = taken.flat()
  const changed = loads.filter((load) => load.outcome.outcome === SHOT.changed)
  const pageOf = new Map(pages.map((page) => [page.name, page]))
  let again = 0
  for (const load of changed) {
    const set = await shootSet([pageOf.get(load.name)], [load.viewport], calls)
    load.alone = settle(load, set, { keep, alone: true })
    again += 1
    progress(`screenshots alone: ${again} of ${changed.length} loads`)
  }
  return { loads, browser }
}
