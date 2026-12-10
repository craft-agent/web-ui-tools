import { rowLength, type PngHeader } from "./header"

/** A run of rows that is filtered on its own: where its first pixel sits, the steps to the next, and its size. */
interface Pass {
  readonly x: number
  readonly y: number
  readonly stepX: number
  readonly stepY: number
  readonly width: number
  readonly height: number
}

/** Where the seven Adam7 passes start and how far apart their pixels and rows are. */
const ADAM7 = [
  { x: 0, y: 0, stepX: 8, stepY: 8 },
  { x: 4, y: 0, stepX: 8, stepY: 8 },
  { x: 0, y: 4, stepX: 4, stepY: 8 },
  { x: 2, y: 0, stepX: 4, stepY: 4 },
  { x: 0, y: 2, stepX: 2, stepY: 4 },
  { x: 1, y: 0, stepX: 2, stepY: 2 },
  { x: 0, y: 1, stepX: 1, stepY: 2 },
] as const

/** The one pass of an image that is not interlaced: every pixel, row after row. */
const WHOLE = { x: 0, y: 0, stepX: 1, stepY: 1 } as const

/** How many pixels of a side of `size` pixels a pass reaches, from `start` every `step`. */
function reach(size: number, start: number, step: number): number {
  return size > start ? Math.ceil((size - start) / step) : 0
}

/** The passes of the image that hold pixels, in the order its data stores them. */
export function passesOf(header: PngHeader): Pass[] {
  return (header.interlaced ? ADAM7 : [WHOLE])
    .map((pass) => ({
      ...pass,
      width: reach(header.width, pass.x, pass.stepX),
      height: reach(header.height, pass.y, pass.stepY),
    }))
    .filter((pass) => pass.width > 0 && pass.height > 0)
}

/** The bytes the image data inflates to: for each row of each pass, its filter byte and its samples. */
export function dataLength(header: PngHeader, passes: readonly Pass[]): number {
  return passes.reduce((total, pass) => total + pass.height * (1 + rowLength(header, pass.width)), 0)
}
