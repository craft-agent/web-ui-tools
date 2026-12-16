import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { OUTCOME, labelDisagrees } from "./measure-focus-judge.mjs"

/** How many pixels a crop reaches beyond the stop and the pixels that differ, on every side. */
export const MARGIN = 40
/** How many characters of a page's path name a file. */
const SLUG_MAX = 80
/** The outcomes whose stops get their images saved. */
const SAVED_OUTCOMES = new Set([OUTCOME.missed, OUTCOME.reported, OUTCOME.faint])

/** A page's path as part of a file's name: every run of characters other than letters and digits made one `-`, cut. */
export function slugOf(page) {
  return page.replace(/[^A-Za-z0-9]+/g, "-").slice(0, SLUG_MAX)
}

/** Whether the images of a stop are saved: it was missed, reported with no fault or faint, or its label and the pixels differ. */
export function wantsShots(stop) {
  return SAVED_OUTCOMES.has(stop.outcome) || labelDisagrees(stop)
}

/**
 * The rectangle `[x, y, width, height]` that every image of a stop is cut to: the stop's `rect` and its `box` together,
 * grown by `MARGIN` on every side and cut to the viewport. A rectangle with nothing of the viewport in it gives the
 * whole viewport.
 */
export function cropOf(stop, { width, height }) {
  const parts = stop.box === null ? [stop.rect] : [stop.rect, stop.box]
  const left = Math.max(0, Math.min(...parts.map((one) => one[0])) - MARGIN)
  const top = Math.max(0, Math.min(...parts.map((one) => one[1])) - MARGIN)
  const right = Math.min(width, Math.max(...parts.map((one) => one[0] + one[2])) + MARGIN)
  const bottom = Math.min(height, Math.max(...parts.map((one) => one[1] + one[3])) + MARGIN)
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : [0, 0, width, height]
}

/** The name of the file of one image (`focused`, `after` or `before`) of a stop of a load. */
export function shotName(load, stop, part) {
  return `${load.kind}-${slugOf(load.page)}-${load.viewport}-s${stop.index}-${part}.png`
}

/**
 * Writes the crops of the stops of a load that want them into `directory`, which is made when missing, from `images`
 * (`{ focused, after, before }` for each stop, in the order of the stops), and gives how many files it wrote.
 */
export async function writeShots(directory, differ, load, images, size) {
  let written = 0
  for (const stop of load.stops.filter(wantsShots)) {
    const parts = images[stop.index]
    if (parts === null || parts === undefined) continue
    mkdirSync(directory, { recursive: true })
    const rectangle = cropOf(stop, size)
    for (const [part, image] of Object.entries(parts)) {
      if (image === null) continue
      writeFileSync(join(directory, shotName(load, stop, part)), await differ.crop(image, rectangle))
      written += 1
    }
  }
  return written
}
