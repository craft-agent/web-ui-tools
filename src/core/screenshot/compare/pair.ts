import type { PngImage } from "../../png/decode"
import { shareOf } from "../../share"
import type { Side } from "./names"
import { countChanged, rectangleOf, withinLimits } from "./pixels"
import { readScreenshot } from "./read"
import type { ComparedPair, FailedPair } from "./schemas"

/** A compared pair as the counts give it, before an image is saved for it. */
export type PairCounts = Omit<ComparedPair, "image">

/** What reading and counting one pair gave: the counts and the two images, or why the pair could not be compared. */
export type PairRead =
  | { readonly ok: true; readonly counts: PairCounts; readonly baseline: PngImage; readonly current: PngImage }
  | { readonly ok: false; readonly failed: FailedPair }

/** The directories a pair's files are read from, by side. */
export type PairDirs = Readonly<Record<Side, string>>

/**
 * Reads the file `name` of the baseline directory and then of the current one, and counts the pixels that changed
 * over the rectangle that covers both. A side that cannot be read, or a rectangle over the limits, gives a failed
 * pair; the current file is not read when the baseline's is not.
 */
export async function readPair(dirs: PairDirs, name: string, threshold: number): Promise<PairRead> {
  const baseline = await readScreenshot(dirs.baseline, name)
  if ("failure" in baseline) return { ok: false, failed: { name, reason: baseline.failure, side: "baseline" } }
  const current = await readScreenshot(dirs.current, name)
  if ("failure" in current) return { ok: false, failed: { name, reason: current.failure, side: "current" } }
  const rectangle = rectangleOf(baseline.image.header, current.image.header)
  if (!withinLimits(rectangle)) return { ok: false, failed: { name, reason: "too_large" } }
  const changed = countChanged(baseline.image, current.image, threshold)
  return {
    ok: true,
    baseline: baseline.image,
    current: current.image,
    counts: {
      name,
      baseline: { width: baseline.image.header.width, height: baseline.image.header.height },
      current: { width: current.image.header.width, height: current.image.header.height },
      pixels: rectangle.pixels,
      changed_pixels: changed,
      changed_ratio: shareOf(changed, rectangle.pixels),
    },
  }
}
