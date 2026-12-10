import { CHANNEL_VALUES } from "./rgba"

/** The values two channels take together. */
const PAIR_VALUES = CHANNEL_VALUES * CHANNEL_VALUES

/** A color's key, which stands for its red, green, blue and alpha as one unsigned 32-bit number, red first. */
export type ColorKey = number

/** A color with how many of the counted pixels have exactly it. */
export interface ColorTally {
  readonly key: ColorKey
  readonly pixels: number
}

/** What the pixels of one group hold: how many distinct colors, and the most common ones in order. */
export interface GroupColors {
  readonly distinct: number
  readonly top: readonly ColorTally[]
}

/** Whether a color of `pixels` pixels and `key` is listed before one of `otherPixels` and `otherKey`: more pixels first, then the lower key. */
function listedBefore(pixels: number, key: ColorKey, otherPixels: number, otherKey: ColorKey): boolean {
  return pixels > otherPixels || (pixels === otherPixels && key < otherKey)
}

/** The `limit` most common colors offered to it, kept in order. */
class TopColors {
  private readonly limit: number
  private readonly keys: Float64Array
  private readonly pixels: Uint32Array
  private size = 0

  constructor(limit: number) {
    this.limit = limit
    this.keys = new Float64Array(limit)
    this.pixels = new Uint32Array(limit)
  }

  /** Whether the color would be listed: fewer than `limit` colors are listed, or it comes before the last of them. */
  accepts(key: ColorKey, pixels: number): boolean {
    const last = this.limit - 1
    return this.size < this.limit || listedBefore(pixels, key, this.pixels[last]!, this.keys[last]!)
  }

  /** Lists a color that `accepts`, in its place, and drops the last when the list was full. */
  insert(key: ColorKey, pixels: number): void {
    let at = Math.min(this.size, this.limit - 1)
    if (this.size < this.limit) this.size++
    while (at > 0 && listedBefore(pixels, key, this.pixels[at - 1]!, this.keys[at - 1]!)) {
      this.pixels[at] = this.pixels[at - 1]!
      this.keys[at] = this.keys[at - 1]!
      at--
    }
    this.pixels[at] = pixels
    this.keys[at] = key
  }

  /** The listed colors, in order. */
  tallies(): ColorTally[] {
    return Array.from({ length: this.size }, (_, index) => ({ key: this.keys[index]!, pixels: this.pixels[index]! }))
  }
}

/** Where the pixels of a group begin and end in the scratch array, by the slot of their red and green: slot `s` holds `[starts[s], starts[s + 1])`. */
function slotStarts(rgba: Uint8Array, slots: number, labels: Uint8Array | undefined): Uint32Array {
  const starts = new Uint32Array(slots + 1)
  const pixels = rgba.length >> 2
  if (labels === undefined) {
    for (let i = 0, offset = 0; i < pixels; i++, offset += 4) {
      starts[rgba[offset]! * CHANNEL_VALUES + rgba[offset + 1]! + 1]!++
    }
  } else {
    for (let i = 0, offset = 0; i < pixels; i++, offset += 4) {
      const label = labels[i]!
      if (label !== 0) starts[(label - 1) * PAIR_VALUES + rgba[offset]! * CHANNEL_VALUES + rgba[offset + 1]! + 1]!++
    }
  }
  for (let slot = 0; slot < slots; slot++) starts[slot + 1]! += starts[slot]!
  return starts
}

/** Writes each counted pixel's blue and alpha into `scratch`, in the order of its slot: the slots start at `starts`. */
function scatter(rgba: Uint8Array, starts: Uint32Array, labels: Uint8Array | undefined, scratch: Uint16Array): void {
  const cursors = starts.slice(0, starts.length - 1)
  const pixels = rgba.length >> 2
  if (labels === undefined) {
    for (let i = 0, offset = 0; i < pixels; i++, offset += 4) {
      const slot = rgba[offset]! * CHANNEL_VALUES + rgba[offset + 1]!
      scratch[cursors[slot]!++] = rgba[offset + 2]! * CHANNEL_VALUES + rgba[offset + 3]!
    }
  } else {
    for (let i = 0, offset = 0; i < pixels; i++, offset += 4) {
      const label = labels[i]!
      if (label === 0) continue
      const slot = (label - 1) * PAIR_VALUES + rgba[offset]! * CHANNEL_VALUES + rgba[offset + 1]!
      scratch[cursors[slot]!++] = rgba[offset + 2]! * CHANNEL_VALUES + rgba[offset + 3]!
    }
  }
}

/**
 * The pixels of an image put in order by their red and green, so that the exact colors of each group can be counted
 * one slot at a time. No structure grows with the number of distinct colors, and no result depends on the order of
 * any map.
 */
export class ColorIndex {
  private readonly starts: Uint32Array
  private readonly scratch: Uint16Array

  /**
   * Indexes the pixels of `rgba` in `groups` groups. `labels` holds the group of each pixel, 1 to `groups`, or 0
   * for a pixel that is in none; without it every pixel is in the one group. `scratch` takes two bytes for each
   * pixel that is in a group and is overwritten, and the index holds it until the next one is made with it.
   */
  constructor(rgba: Uint8Array, groups: number, scratch: Uint16Array, labels?: Uint8Array) {
    this.starts = slotStarts(rgba, groups * PAIR_VALUES, labels)
    scatter(rgba, this.starts, labels, scratch)
    this.scratch = scratch
  }

  /**
   * The `limit` most common exact colors of `group` (from 0), counted by red, green, blue and alpha: more pixels
   * first, then the lower key. A color for which `accept` is given and gives false is not listed, but is counted
   * among the distinct ones; `accept` is asked only of a color that would be listed.
   */
  top(group: number, limit: number, accept?: (key: ColorKey) => boolean): GroupColors {
    const { starts, scratch } = this
    const counter = new Uint32Array(PAIR_VALUES)
    const top = new TopColors(limit)
    let distinct = 0
    for (let pair = 0; pair < PAIR_VALUES; pair++) {
      const slot = group * PAIR_VALUES + pair
      const begin = starts[slot]!
      const end = starts[slot + 1]!
      if (begin === end) continue
      for (let at = begin; at < end; at++) counter[scratch[at]!]!++
      for (let at = begin; at < end; at++) {
        const value = scratch[at]!
        const pixels = counter[value]!
        if (pixels === 0) continue
        counter[value] = 0
        const key = pair * PAIR_VALUES + value
        distinct++
        if (top.accepts(key, pixels) && (accept === undefined || accept(key))) top.insert(key, pixels)
      }
    }
    return { distinct, top: top.tallies() }
  }
}
