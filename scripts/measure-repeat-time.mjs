import { engineEntry } from "./measure-check.mjs"
import { SCHEME, VIEWPORTS } from "./measure-load.mjs"
import { DESKTOP_ONLY, sentOf } from "./measure-repeat-pages.mjs"
import { firstLine } from "./measure-shared.mjs"

/** The colour scheme a call of the timing adds to the one every load has. */
const DARK = "dark"
/** How many pages of each kind the timed calls are made of: the first of its list. */
const FIRST_PAGES = 10
/** How many milliseconds make a second. */
const MS = 1000
/**
 * The shapes of the timed calls, from the smallest: how many `pages` a call holds, at which `viewports` and in which
 * `schemes`, and how many `calls` of it are timed, each over pages no call of the shape has had.
 */
export const SHAPES = [
  { pages: 1, viewports: DESKTOP_ONLY, schemes: [SCHEME], calls: 10 },
  { pages: 1, viewports: VIEWPORTS, schemes: [SCHEME], calls: 10 },
  { pages: 5, viewports: VIEWPORTS, schemes: [SCHEME], calls: 2 },
  { pages: 10, viewports: VIEWPORTS, schemes: [SCHEME], calls: 1 },
  { pages: 6, viewports: VIEWPORTS, schemes: [SCHEME, DARK], calls: 1 },
]

/** How many loads a call of a shape makes: its pages at each viewport in each scheme. */
export const loadsOf = (shape) => shape.pages * shape.viewports.length * shape.schemes.length

/**
 * The calls to time: for each kind, over the first ten of its pages, the calls of every shape that its pages fill.
 * Each is `{ kind, loads, pages, paths, viewports, schemes }`, with the `{ name, url }` of its pages and their paths.
 */
export function timingPlan(pages) {
  const kinds = [...new Set(pages.map((page) => page.kind))]
  return kinds.flatMap((kind) => {
    const first = pages.filter((page) => page.kind === kind).slice(0, FIRST_PAGES)
    return SHAPES.flatMap((shape) =>
      Array.from({ length: shape.calls }, (_, at) => first.slice(at * shape.pages, (at + 1) * shape.pages))
        .filter((group) => group.length === shape.pages)
        .map((group) => ({
          kind,
          loads: loadsOf(shape),
          pages: group.map(sentOf),
          paths: group.map((page) => page.page),
          viewports: shape.viewports,
          schemes: shape.schemes,
        })),
    )
  })
}

/**
 * Times each call of the plan, one at a time, as the wall time of `call(pages, viewports, schemes)`, which is a run
 * of the command line. Gives `{ kind, loads, pages, seconds, ran, why? }` for each, `pages` being the paths of its
 * pages, so that a slow call can be read page by page; a call ran when it gave a result. Ends with `notRun` set when
 * the engine is not there.
 */
export async function runTiming({ plan, call, progress }) {
  const timed = []
  for (const item of plan) {
    const start = performance.now()
    const reply = await call(item.pages, item.viewports, item.schemes)
    const seconds = (performance.now() - start) / MS
    const entry = engineEntry(reply.result)
    if (entry) throw Object.assign(new Error(`${entry.reason}; run: ${entry.action}`), { notRun: true })
    const ran = reply.result !== undefined
    const why = ran
      ? undefined
      : `${reply.error?.code ?? "no_reply"}: ${firstLine(reply.error?.message ?? "no result")}`
    timed.push({ kind: item.kind, loads: item.loads, pages: item.paths, seconds, ran, ...(ran ? {} : { why }) })
    progress(`time: ${timed.length} of ${plan.length} calls`)
  }
  return timed
}
