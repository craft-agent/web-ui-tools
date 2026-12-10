import { Buffer } from "node:buffer"
import { MAX_NOT_RUN, MAX_RESULT_BYTES } from "../../page/limits"
import type { ScreenshotCompareOutput } from "./schemas"

/** The lists of a result that lose their last entries to its byte budget. */
const LISTS = ["pairs", "only_baseline", "only_current", "failed", "not_run"] as const

type ListName = (typeof LISTS)[number]

type Cut = NonNullable<ScreenshotCompareOutput["cut"]>

/** One stage of leaving entries out: a list is cut from its end down to `floor` entries, or less of it when the result fits sooner. */
interface Stage {
  readonly list: ListName
  readonly floor: number
}

/** The JSON bytes of a value. */
function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8")
}

/** The JSON bytes of the commas between `count` entries of a list. */
function gapBytes(count: number): number {
  return Math.max(count - 1, 0)
}

/** A record that holds `make(list)` for each of the lists. */
function perList<T>(make: (list: ListName) => T): Record<ListName, T> {
  return Object.fromEntries(LISTS.map((list) => [list, make(list)])) as Record<ListName, T>
}

/** The `cut` of a result: each list that lost entries, with how many; `undefined` when none did. */
function cutOf(left: Record<ListName, number>): Cut | undefined {
  const lost = Object.fromEntries(LISTS.filter((list) => left[list] > 0).map((list) => [list, left[list]]))
  return Object.keys(lost).length > 0 ? lost : undefined
}

/**
 * The result cut to the byte budget of {@link MAX_RESULT_BYTES} of JSON, and to {@link MAX_NOT_RUN} entries of
 * `not_run`. `result` is whole, with no `cut`, and lists its changed pairs before its unchanged ones. Entries go
 * from the end of a list, in this order until the result fits: unchanged pairs, `only_current`, `only_baseline`,
 * `not_run`, `failed`, then changed pairs, the smallest shares first. What stays keeps its order, `counts` stay
 * whole, and `cut` is present only when something was left out, with the positive keys. No step serializes the
 * result again: each entry's own size is counted once.
 */
export function fitResult(result: ScreenshotCompareOutput): ScreenshotCompareOutput {
  const { errors, note, ...head } = result
  const lists: Record<ListName, readonly unknown[]> = {
    pairs: result.pairs,
    only_baseline: result.only_baseline,
    only_current: result.only_current,
    failed: result.failed,
    not_run: result.not_run.slice(0, MAX_NOT_RUN),
  }
  const total = perList((list) => result[list].length)
  const sizes = perList((list) => lists[list].map(bytesOf))
  const listBytes = perList((list) => sizes[list].reduce((sum, size) => sum + size, 0))
  const kept = perList((list) => lists[list].length)
  const shellBytes = bytesOf({ ...result, pairs: [], only_baseline: [], only_current: [], failed: [], not_run: [] })
  const left = () => perList((list) => total[list] - kept[list])
  const fits = (): boolean => {
    const lost = cutOf(left())
    const cutBytes = lost === undefined ? 0 : Buffer.byteLength(`,"cut":${JSON.stringify(lost)}`)
    const bodyBytes = LISTS.reduce((sum, list) => sum + listBytes[list] + gapBytes(kept[list]), 0)
    return shellBytes + bodyBytes + cutBytes <= MAX_RESULT_BYTES
  }
  const changed = result.pairs.filter(({ changed_pixels }) => changed_pixels > 0).length
  const stages: Stage[] = [
    { list: "pairs", floor: changed },
    { list: "only_current", floor: 0 },
    { list: "only_baseline", floor: 0 },
    { list: "not_run", floor: 0 },
    { list: "failed", floor: 0 },
    { list: "pairs", floor: 0 },
  ]
  for (const { list, floor } of stages) {
    while (kept[list] > floor && !fits()) {
      kept[list] -= 1
      listBytes[list] -= sizes[list][kept[list]]!
    }
  }
  const lost = cutOf(left())
  return {
    ...head,
    pairs: result.pairs.slice(0, kept.pairs),
    only_baseline: result.only_baseline.slice(0, kept.only_baseline),
    only_current: result.only_current.slice(0, kept.only_current),
    failed: result.failed.slice(0, kept.failed),
    not_run: result.not_run.slice(0, kept.not_run),
    ...(lost !== undefined && { cut: lost }),
    ...(errors !== undefined && { errors }),
    note,
  }
}
