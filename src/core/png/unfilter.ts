import { damaged } from "./error"

/** The filter types of the specification. */
export const FILTER = { none: 0, sub: 1, up: 2, average: 3, paeth: 4 } as const

/** Undoes the Sub filter on one row, in place. */
function unSub(data: Uint8Array, row: number, length: number, step: number): void {
  for (let index = step; index < length; index++) data[row + index] += data[row + index - step]!
}

/** Undoes the Up filter on one row, in place, given the row above. */
function unUp(data: Uint8Array, row: number, length: number, above: Uint8Array, aboveStart: number): void {
  for (let index = 0; index < length; index++) data[row + index] += above[aboveStart + index]!
}

/** Undoes the Average filter on one row, in place, given the row above. */
function unAverage(
  data: Uint8Array,
  row: number,
  length: number,
  step: number,
  above: Uint8Array,
  aboveStart: number,
): void {
  for (let index = 0; index < step; index++) data[row + index] += above[aboveStart + index]! >> 1
  for (let index = step; index < length; index++) {
    data[row + index] += (data[row + index - step]! + above[aboveStart + index]!) >> 1
  }
}

/** Undoes the Paeth filter on one row, in place, given the row above. */
function unPaeth(
  data: Uint8Array,
  row: number,
  length: number,
  step: number,
  above: Uint8Array,
  aboveStart: number,
): void {
  for (let index = 0; index < step; index++) data[row + index] += above[aboveStart + index]!
  for (let index = step; index < length; index++) {
    const left = data[row + index - step]!
    const up = above[aboveStart + index]!
    const upLeft = above[aboveStart + index - step]!
    const base = left + up - upLeft
    const distLeft = Math.abs(base - left)
    const distUp = Math.abs(base - up)
    const distUpLeft = Math.abs(base - upLeft)
    data[row + index] += distLeft <= distUp && distLeft <= distUpLeft ? left : distUp <= distUpLeft ? up : upLeft
  }
}

/**
 * Undoes the filters of `rows` rows of one pass, in place. The rows start at `offset`, each as its filter byte and
 * then `length` bytes of samples; `step` is the bytes of one pixel, at least one. Throws PngError on a filter type
 * the specification does not have.
 */
export function unfilterRows(data: Uint8Array, offset: number, rows: number, length: number, step: number): void {
  let above: Uint8Array = new Uint8Array(length)
  let aboveStart = 0
  for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
    const filterAt = offset + rowIndex * (length + 1)
    const row = filterAt + 1
    switch (data[filterAt]) {
      case FILTER.none:
        break
      case FILTER.sub:
        unSub(data, row, length, step)
        break
      case FILTER.up:
        unUp(data, row, length, above, aboveStart)
        break
      case FILTER.average:
        unAverage(data, row, length, step, above, aboveStart)
        break
      case FILTER.paeth:
        unPaeth(data, row, length, step, above, aboveStart)
        break
      default:
        throw damaged("A row of the image data has a filter type above 4.")
    }
    above = data
    aboveStart = row
  }
}
