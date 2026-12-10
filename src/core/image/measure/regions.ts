import { CellFiller } from "./flood"
import type { Box } from "./types"

/** A cell that holds a foreground pixel and belongs to no region yet; a cell with no foreground holds 0. */
const OCCUPIED = 1

/** A cell of a region; the cells of the listed region `k` (from 1) hold `VISITED + k`. */
const VISITED = 2

/** A value above any coordinate, for a minimum that nothing has lowered yet. */
const NO_MINIMUM = 0x7fffffff

/** A group of foreground pixels: how many, and the smallest box around them. */
export interface Region {
  readonly pixels: number
  readonly box: Box
}

/** The regions of a foreground, with what is needed to tell their pixels apart. */
export interface RegionScan {
  /** How many regions there are, listed or not. */
  readonly count: number
  /** The first regions, by pixels, then the box's top, then its left. */
  readonly listed: readonly Region[]
  /** The smallest box around all the foreground. */
  readonly box: Box
  readonly width: number
  readonly height: number
  readonly gap: number
  readonly cols: number
  readonly cells: Uint8Array
}

/** The pixels of a group and the extremes of their coordinates, for a group built up pixel by pixel. */
class Extent {
  pixels = 0
  minX = NO_MINIMUM
  minY = NO_MINIMUM
  maxX = -1
  maxY = -1
  /** The first cell of the group in reading order. */
  seed = 0

  /** Empties the extent, for a group that begins at cell `seed`. */
  reset(seed: number): void {
    this.pixels = 0
    this.minX = NO_MINIMUM
    this.minY = NO_MINIMUM
    this.maxX = -1
    this.maxY = -1
    this.seed = seed
  }

  /** Adds the pixel at `x`, `y`. */
  add(x: number, y: number): void {
    this.pixels++
    if (x < this.minX) this.minX = x
    if (x > this.maxX) this.maxX = x
    if (y < this.minY) this.minY = y
    if (y > this.maxY) this.maxY = y
  }

  /** Adds everything `other` holds. */
  merge(other: Extent): void {
    this.pixels += other.pixels
    this.minX = Math.min(this.minX, other.minX)
    this.minY = Math.min(this.minY, other.minY)
    this.maxX = Math.max(this.maxX, other.maxX)
    this.maxY = Math.max(this.maxY, other.maxY)
  }

  /** A copy that later additions to this extent do not change. */
  copy(): Extent {
    const copy = new Extent()
    copy.reset(this.seed)
    copy.merge(this)
    return copy
  }

  /** The smallest box around the pixels. */
  box(): Box {
    return { x: this.minX, y: this.minY, width: this.maxX - this.minX + 1, height: this.maxY - this.minY + 1 }
  }
}

/** Whether `a` is listed before `b`: more pixels first, then the higher box, then the one further left. */
function listedBefore(a: Extent, b: Extent): boolean {
  if (a.pixels !== b.pixels) return a.pixels > b.pixels
  if (a.minY !== b.minY) return a.minY < b.minY
  return a.minX < b.minX
}

/** The `limit` regions offered to it that come first, in order; of equal ones, the one offered first comes first. */
class FirstRegions {
  readonly extents: Extent[] = []
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  /** Lists a copy of the region unless `limit` regions that come before it are listed. */
  offer(region: Extent): void {
    const full = this.extents.length === this.limit
    if (full && !listedBefore(region, this.extents[this.limit - 1]!)) return
    let at = full ? this.limit - 1 : this.extents.length
    while (at > 0 && listedBefore(region, this.extents[at - 1]!)) {
      this.extents[at] = this.extents[at - 1]!
      at--
    }
    this.extents[at] = region.copy()
  }
}

/** The cells of `gap` pixels from the top left, each `OCCUPIED` when it holds a foreground pixel of `mask` and 0 when not. */
function occupiedCells(mask: Uint8Array, width: number, height: number, gap: number, cols: number): Uint8Array {
  const cells = new Uint8Array(cols * Math.ceil(height / gap))
  for (let y = 0; y < height; y++) {
    const row = y * width
    const cellRow = Math.floor(y / gap) * cols
    for (let col = 0; col < cols; col++) {
      const first = row + col * gap
      const end = Math.min(first + gap, row + width)
      for (let i = first; i < end; i++) {
        if (mask[i] !== 0) {
          cells[cellRow + col] = OCCUPIED
          break
        }
      }
    }
  }
  return cells
}

/**
 * The regions of the foreground in `mask` (one nonzero byte for each foreground pixel, top row first): the image is
 * cut into square cells of `gap` pixels from its top left, and the cells that hold foreground and touch, corners
 * included, are one region. `limit` regions are listed.
 */
export function scanRegions(mask: Uint8Array, width: number, height: number, gap: number, limit: number): RegionScan {
  const cols = Math.ceil(width / gap)
  const rows = Math.ceil(height / gap)
  const cells = occupiedCells(mask, width, height, gap, cols)
  const filler = new CellFiller(cells, cols, rows)
  const region = new Extent()
  const whole = new Extent()
  const first = new FirstRegions(limit)
  let count = 0
  const visit = (cell: number): void => {
    const cellY = Math.floor(cell / cols)
    const x0 = (cell - cellY * cols) * gap
    const y0 = cellY * gap
    const x1 = Math.min(x0 + gap, width)
    const y1 = Math.min(y0 + gap, height)
    for (let y = y0; y < y1; y++) {
      for (let i = y * width + x0, end = y * width + x1; i < end; i++) {
        if (mask[i] !== 0) region.add(i - y * width, y)
      }
    }
  }
  for (let cell = 0; cell < cells.length; cell++) {
    if (cells[cell] !== OCCUPIED) continue
    region.reset(cell)
    filler.fill(cell, OCCUPIED, VISITED, visit)
    count++
    whole.merge(region)
    first.offer(region)
  }
  for (const [index, listed] of first.extents.entries()) filler.fill(listed.seed, VISITED, VISITED + index + 1)
  return {
    count,
    listed: first.extents.map((extent) => ({ pixels: extent.pixels, box: extent.box() })),
    box: whole.box(),
    width,
    height,
    gap,
    cols,
    cells,
  }
}

/**
 * Rewrites `mask`, which `scan` was made of: each foreground pixel of the listed region `k` (from 1, in the order of
 * `scan.listed`) becomes `k`, and every other pixel 0.
 */
export function labelListedPixels(scan: RegionScan, mask: Uint8Array): void {
  const { width, height, gap, cols, cells } = scan
  for (let y = 0; y < height; y++) {
    const row = y * width
    const cellRow = Math.floor(y / gap) * cols
    for (let col = 0; col < cols; col++) {
      const state = cells[cellRow + col]!
      const label = state > VISITED ? state - VISITED : 0
      const first = row + col * gap
      const end = Math.min(first + gap, row + width)
      for (let i = first; i < end; i++) {
        if (mask[i] !== 0) mask[i] = label
      }
    }
  }
}
