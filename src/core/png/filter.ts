import { FILTER } from "./unfilter"

/** The absolute value of each byte read as a signed one, which the specification's heuristic sums. */
const SIGNED_SIZE = Uint8Array.from({ length: 256 }, (_, byte) => (byte < 128 ? byte : 256 - byte))

/**
 * Filters one row into `out` at `outStart`: a filter byte, then the row's bytes filtered by whichever of None, Sub
 * and Up gives the smallest sum of its filtered bytes read as signed (the earlier of them on a tie). `above` is the
 * row before it, zeros for the first row, and `step` the bytes of one pixel.
 */
export function filterRow(row: Uint8Array, above: Uint8Array, step: number, out: Uint8Array, outStart: number): void {
  let none = 0
  let sub = 0
  let up = 0
  for (let index = 0; index < row.length; index++) {
    const byte = row[index]!
    none += SIGNED_SIZE[byte]!
    sub += SIGNED_SIZE[(byte - (index < step ? 0 : row[index - step]!)) & 0xff]!
    up += SIGNED_SIZE[(byte - above[index]!) & 0xff]!
  }
  const first = outStart + 1
  if (none <= sub && none <= up) {
    out[outStart] = FILTER.none
    out.set(row, first)
  } else if (sub <= up) {
    out[outStart] = FILTER.sub
    for (let index = 0; index < row.length; index++) {
      out[first + index] = row[index]! - (index < step ? 0 : row[index - step]!)
    }
  } else {
    out[outStart] = FILTER.up
    for (let index = 0; index < row.length; index++) out[first + index] = row[index]! - above[index]!
  }
}
