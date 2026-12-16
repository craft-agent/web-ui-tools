import { SCHEME } from "./measure-load.mjs"

/** How one load's two screenshots compare. */
export const SHOT = {
  same: "same",
  changed: "changed",
  once: "once",
  failed: "failed",
  notRun: "not_run",
}
/** What the reasons of a load that gave no file say when the saves gave none. */
const NO_REASON = "no reason given"

/** The name of the file a load is saved as: `<page>-<viewport>-<scheme>.png`. */
export const fileOf = (name, viewport) => `${name}-${viewport}-${SCHEME}.png`

/** Whether a save, `{ result }` or `{ failed }`, holds a file for the load. */
const savedFile = (taken, load) =>
  taken.result?.files.some((file) => file.page === load.name && file.viewport === load.viewport) ?? false

/** Why a save gave no file for the load: the failure of its call, or the reasons its `not_run` entries give. */
function reasonsOf(taken, load) {
  if (taken.failed !== undefined) return [taken.failed]
  return taken.result.not_run
    .filter((entry) => entry.page === load.name && entry.viewport === load.viewport)
    .map((entry) => (entry.detail === undefined ? entry.reason : `${entry.reason}: ${entry.detail}`))
}

/** What a pair the comparison lists says, as an outcome. */
function pairOutcome(pair) {
  if (pair.changed_pixels === 0) return { outcome: SHOT.same }
  const { changed_pixels: changedPixels, pixels, changed_ratio: ratio, baseline, current, image } = pair
  return {
    outcome: SHOT.changed,
    changed_pixels: changedPixels,
    pixels,
    changed_ratio: ratio,
    baseline,
    current,
    image,
  }
}

/** The outcome of a load both saves hold a file for, from the comparison of their folders. */
function comparedOutcome(file, compared) {
  if (compared === null) return { outcome: SHOT.failed, why: "the folders were not compared" }
  if (compared.failed !== undefined) return { outcome: SHOT.failed, why: compared.failed }
  const result = compared.result
  const pair = result.pairs.find((one) => one.name === file)
  if (pair) return pairOutcome(pair)
  const failed = result.failed.find((one) => one.name === file)
  if (failed) return { outcome: SHOT.failed, why: failed.side ? `${failed.reason} (${failed.side})` : failed.reason }
  const unreached = result.not_run.find((one) => one.name === file)
  if (unreached) return { outcome: SHOT.failed, why: `not reached: ${unreached.reason}` }
  if (result.only_baseline.includes(file) || result.only_current.includes(file)) return { outcome: SHOT.once }
  return { outcome: SHOT.failed, why: "the comparison lists it nowhere" }
}

/**
 * The outcome of a load, `{ name, viewport }`, from what two saves of it and the comparison of their folders gave.
 * Each of `first` and `second` is `{ result }` or `{ failed }` of a call of `webui_screenshot_create`; `compared` is
 * that of `webui_screenshot_compare`, or none when it was not called. A load is `same` (no changed pixel), `changed`
 * (with the changed pixels, the pixels, the ratio, both sizes and the path of the comparison's image), `once` (a
 * file in one folder only, `in` the first or the second), `failed` (the pair could not be compared, with its `why`) or
 * `not_run` (no file either time, with the reasons the saves gave).
 */
export function outcomeOf(load, { first, second, compared }) {
  const held = [first, second].map((taken) => savedFile(taken, load))
  if (!held[0] && !held[1]) {
    const reasons = [...new Set([first, second].flatMap((taken) => reasonsOf(taken, load)))]
    return { outcome: SHOT.notRun, why: reasons.length > 0 ? reasons : [NO_REASON] }
  }
  if (held[0] !== held[1]) return { outcome: SHOT.once, in: held[0] ? "first" : "second" }
  return comparedOutcome(fileOf(load.name, load.viewport), compared)
}
