import { describe, expect, test } from "bun:test"
import { measurePixels, type Box, type MeasuredImage } from "./measure"
import { flat, seededRandom, setPixel, type Pixel } from "./measure.testing"

/** A region as a plain reading of the rules gives it: its pixels, its box and its pixels' colors by "#rrggbb/alpha". */
interface ReferenceRegion {
  pixels: number
  box: Box
  colors: Map<string, number>
}

/** The background of the images below, which is also their most common color. */
const BLACK: Pixel = [0, 0, 0, 255]

/** The three colors the foreground of the images below takes. */
const MARKS: readonly Pixel[] = [
  [255, 255, 255, 255],
  [255, 0, 0, 255],
  [255, 0, 0, 128],
]

/** An image of `width` by `height` that is black but for about `percent` in 100 of its pixels, each one of `MARKS`. */
function speckled(width: number, height: number, percent: number, seed: number): MeasuredImage {
  const next = seededRandom(seed)
  const image = flat(width, height, BLACK)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (next(100) < percent) setPixel(image, x, y, MARKS[next(MARKS.length)]!)
    }
  }
  return image
}

/** The key "#rrggbb/alpha" of the pixel at `x`, `y`. */
function colorAt(image: MeasuredImage, x: number, y: number): string {
  const offset = (y * image.width + x) * 4
  const [red, green, blue, alpha] = image.rgba.subarray(offset, offset + 4)
  return `${[red, green, blue].map((value) => value!.toString(16).padStart(2, "0")).join("")}/${alpha}`
}

/** The regions of the pixels of `image` that are not black, found by a flood over the cells of `gap`, in the order the rules give. */
function referenceRegions(image: MeasuredImage, gap: number): ReferenceRegion[] {
  const { width, height } = image
  const cols = Math.ceil(width / gap)
  const rows = Math.ceil(height / gap)
  const occupied = new Set<number>()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (colorAt(image, x, y) !== "000000/255") occupied.add(Math.floor(y / gap) * cols + Math.floor(x / gap))
    }
  }
  const seen = new Set<number>()
  const regions: ReferenceRegion[] = []
  for (const start of [...occupied].sort((a, b) => a - b)) {
    if (seen.has(start)) continue
    const group = new Set<number>([start])
    const queue = [start]
    seen.add(start)
    while (queue.length > 0) {
      const cell = queue.pop()!
      const cellX = cell % cols
      const cellY = Math.floor(cell / cols)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = cellX + dx
          const y = cellY + dy
          const next = y * cols + x
          if (x < 0 || y < 0 || x >= cols || y >= rows || !occupied.has(next) || seen.has(next)) continue
          seen.add(next)
          group.add(next)
          queue.push(next)
        }
      }
    }
    const region: ReferenceRegion = { pixels: 0, box: { x: width, y: height, width: 0, height: 0 }, colors: new Map() }
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const color = colorAt(image, x, y)
        if (color === "000000/255" || !group.has(Math.floor(y / gap) * cols + Math.floor(x / gap))) continue
        region.pixels++
        region.box = { ...region.box, x: Math.min(region.box.x, x), y: Math.min(region.box.y, y) }
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
        region.colors.set(color, (region.colors.get(color) ?? 0) + 1)
      }
    }
    region.box = { ...region.box, width: maxX - region.box.x + 1, height: maxY - region.box.y + 1 }
    regions.push(region)
  }
  return regions.sort((a, b) => b.pixels - a.pixels || a.box.y - b.box.y || a.box.x - b.box.x)
}

/** The most common of a region's colors as "#rrggbb/alpha" with its pixels: equal counts by the color's text, which orders as red, green, blue, alpha. */
function commonColor(region: ReferenceRegion): [string, number] {
  return [...region.colors].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]!
}

/** Each case: the image's size, the share of its pixels that are foreground, the seed and the gap. */
const CASES: readonly (readonly [width: number, height: number, percent: number, seed: number, gap: number])[] = [
  [60, 40, 1, 21, 1],
  [60, 40, 12, 22, 1],
  [90, 70, 1, 23, 4],
  [90, 70, 3, 24, 5],
  [100, 100, 1, 25, 16],
  [101, 67, 2, 26, 7],
  [64, 64, 40, 27, 3],
  [150, 90, 1, 28, 16],
  [33, 50, 50, 29, 256],
]

describe("the regions of a speckled image", () => {
  test.each(CASES)(
    "agree with a flood over the cells on %dx%d at %d%% (seed %d, gap %d)",
    (width, height, percent, seed, gap) => {
      const image = speckled(width, height, percent, seed)
      const expected = referenceRegions(image, gap)
      const measures = measurePixels(image, { gap })
      expect(measures.counts.regions).toBe(expected.length)
      const listed = measures.regions.map((region) => [region.pixels, region.box])
      expect(listed).toEqual(expected.slice(0, 20).map((region) => [region.pixels, region.box]))
      const colors = measures.regions.map((region) => [
        `${region.color!.hex.slice(1)}/${region.color!.alpha}`,
        region.color!.pixels,
      ])
      expect(colors).toEqual(expected.slice(0, 20).map(commonColor))
    },
  )
})
