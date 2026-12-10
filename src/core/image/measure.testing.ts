import type { MeasuredImage } from "./measure"
import { BYTES_PER_PIXEL, CHANNEL_MAX, CHANNEL_VALUES } from "./measure/rgba"

/** A pixel as red, green, blue and alpha. */
export type Pixel = readonly [red: number, green: number, blue: number, alpha?: number]

/** The pixel of "#rrggbb", opaque unless `alpha` is given. */
export function pixelOf(hex: string, alpha = CHANNEL_MAX): Pixel {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & CHANNEL_MAX, (value >> 8) & CHANNEL_MAX, value & CHANNEL_MAX, alpha]
}

/** An image of `width` by `height` of one color. */
export function flat(width: number, height: number, pixel: Pixel): MeasuredImage {
  const rgba = new Uint8Array(width * height * BYTES_PER_PIXEL)
  for (let offset = 0; offset < rgba.length; offset += BYTES_PER_PIXEL)
    rgba.set([pixel[0], pixel[1], pixel[2], pixel[3] ?? CHANNEL_MAX], offset)
  return { width, height, rgba }
}

/** Sets the pixel at `x`, `y` of `image`. */
export function setPixel(image: MeasuredImage, x: number, y: number, pixel: Pixel): void {
  image.rgba.set([pixel[0], pixel[1], pixel[2], pixel[3] ?? CHANNEL_MAX], (y * image.width + x) * BYTES_PER_PIXEL)
}

/** Sets the `width` by `height` pixels from `x`, `y` of `image` to `pixel`. */
export function fillBlock(
  image: MeasuredImage,
  x: number,
  y: number,
  width: number,
  height: number,
  pixel: Pixel,
): void {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) setPixel(image, column, row, pixel)
  }
}

/** An image of `width` by `height` of one color, with the single pixels `marks` set. */
export function marked(
  width: number,
  height: number,
  background: Pixel,
  marks: readonly (readonly [x: number, y: number])[],
  mark: Pixel = [CHANNEL_MAX, CHANNEL_MAX, CHANNEL_MAX],
): MeasuredImage {
  const image = flat(width, height, background)
  for (const [x, y] of marks) setPixel(image, x, y, mark)
  return image
}

/** The unit's acceptance image: 200 by 100 of #0b1f3a, a block of #ffffff 80 by 40 at 60, 30 and one #ff0000 pixel at 5, 7. */
export function acceptanceImage(): MeasuredImage {
  const image = flat(200, 100, pixelOf("#0b1f3a"))
  fillBlock(image, 60, 30, 80, 40, pixelOf("#ffffff"))
  setPixel(image, 5, 7, pixelOf("#ff0000"))
  return image
}

/** A generator of whole numbers from 0 up to but not including a bound, the same for the same seed. */
export function seededRandom(seed: number): (bound: number) => number {
  let state = seed >>> 0
  return (bound) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 2 ** 32) * bound)
  }
}

/** An image of `width` by `height` whose every pixel is one of `palette`, chosen by seed `seed`. */
export function randomImage(width: number, height: number, palette: number, seed: number): MeasuredImage {
  const next = seededRandom(seed)
  const colors = Array.from(
    { length: palette },
    () => [next(CHANNEL_VALUES), next(CHANNEL_VALUES), next(CHANNEL_VALUES), next(CHANNEL_VALUES)] as const,
  )
  const image = flat(width, height, [0, 0, 0])
  for (let offset = 0; offset < image.rgba.length; offset += BYTES_PER_PIXEL)
    image.rgba.set(colors[next(palette)]!, offset)
  return image
}

/** An image of `width` by `height` in which no two pixels have the same color: each pixel's number is its color. */
export function distinctImage(width: number, height: number): MeasuredImage {
  const rgba = new Uint8Array(width * height * BYTES_PER_PIXEL)
  const view = new DataView(rgba.buffer)
  for (let index = 0; index < width * height; index++)
    view.setUint32(index * BYTES_PER_PIXEL, Math.imul(index, 2_654_435_761) >>> 0)
  return { width, height, rgba }
}
