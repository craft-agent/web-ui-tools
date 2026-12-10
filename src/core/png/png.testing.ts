import type { PngHeader } from "./header"

/** The width of every image of the fixtures. */
export const PATTERN_WIDTH = 11

/** The height of every image of the fixtures. */
export const PATTERN_HEIGHT = 9

/** The patterns the fixtures hold; `fixtures/README.md` gives their formulas. */
export type PatternName = "grey" | "grey-alpha" | "rgb" | "rgba" | "palette" | "palette-alpha" | "grey-key" | "rgb-key"

/** The color type of each pattern and the bit depths it is made at. */
export const PATTERNS: Readonly<Record<PatternName, { colorType: PngHeader["colorType"]; depths: number[] }>> = {
  grey: { colorType: 0, depths: [1, 2, 4, 8, 16] },
  "grey-alpha": { colorType: 4, depths: [8, 16] },
  rgb: { colorType: 2, depths: [8, 16] },
  rgba: { colorType: 6, depths: [8, 16] },
  palette: { colorType: 3, depths: [1, 2, 4, 8] },
  "palette-alpha": { colorType: 3, depths: [4] },
  "grey-key": { colorType: 0, depths: [8] },
  "rgb-key": { colorType: 2, depths: [8] },
}

/** The index of the pixel of the `grey-key` and `rgb-key` patterns that the color key makes transparent. */
const KEYED_PIXEL = 40

/** A grey sample of 16 bits, which the 16-bit patterns share. */
function sixteen(n: number): number {
  return (n * 2731 + 12345) % 65536
}

/** The red, green and blue samples of the `rgb` pattern at depth 8 or 16 for pixel `n`. */
function rgbSamples(depth: number, n: number): [number, number, number] {
  return depth === 8
    ? [(n * 7) % 256, (n * 13 + 50) % 256, 255 - n * 2]
    : [sixteen(n), (n * 4099 + 777) % 65536, (n * 1237 + 40000) % 65536]
}

/** The grey and alpha samples of the `grey-alpha` pattern at depth 8 or 16 for pixel `n`. */
function greyAlphaSamples(depth: number, n: number): [number, number] {
  return depth === 8 ? [(n * 5) % 256, 1 + ((n * 37) % 255)] : [sixteen(n), 256 + ((n * 4099) % 65280)]
}

/** The red, green and blue of palette entry `index` in the `palette` patterns. */
export function paletteEntry(index: number): [number, number, number] {
  return [(index * 53) % 256, (index * 101 + 30) % 256, (((255 - index * 7) % 256) + 256) % 256]
}

/** The alpha of palette entry `index` in the `palette-alpha` pattern. */
export function paletteAlpha(index: number): number {
  return index <= 4 ? (index * 67 + 5) % 256 : 255
}

/** The 8-bit RGBA of pixel `n` of a pattern at a bit depth. */
function pixelOf(name: PatternName, depth: number, n: number): [number, number, number, number] {
  const to8 = (sample: number): number => (depth === 16 ? sample >> 8 : sample)
  switch (name) {
    case "grey": {
      const grey = depth === 16 ? to8(sixteen(n)) : (n % 2 ** depth) * (255 / (2 ** depth - 1))
      return [grey, grey, grey, 255]
    }
    case "grey-alpha": {
      const [grey, alpha] = greyAlphaSamples(depth, n)
      return [to8(grey), to8(grey), to8(grey), to8(alpha)]
    }
    case "rgb": {
      const [red, green, blue] = rgbSamples(depth, n)
      return [to8(red), to8(green), to8(blue), 255]
    }
    case "rgba": {
      const [red, green, blue] = rgbSamples(depth, n)
      return [to8(red), to8(green), to8(blue), to8(greyAlphaSamples(depth, n)[1])]
    }
    case "palette":
      return [...paletteEntry(n % 2 ** depth), 255]
    case "palette-alpha":
      return [...paletteEntry(n % 16), paletteAlpha(n % 16)]
    case "grey-key": {
      const grey = n % 256
      return [grey, grey, grey, n === KEYED_PIXEL ? 0 : 255]
    }
    case "rgb-key": {
      const [red, green, blue] = rgbSamples(8, n)
      return [red, green, blue, n === KEYED_PIXEL ? 0 : 255]
    }
  }
}

/** The 8-bit RGBA a pattern at a bit depth must decode to, row by row. */
export function patternRgba(name: PatternName, depth: number): Uint8Array {
  const rgba = new Uint8Array(PATTERN_WIDTH * PATTERN_HEIGHT * 4)
  for (let n = 0; n < PATTERN_WIDTH * PATTERN_HEIGHT; n++) rgba.set(pixelOf(name, depth, n), n * 4)
  return rgba
}

/** What a fixture's file name says: `<pattern>-<depth>-<program>[-adam7].png`. */
interface FixtureName {
  readonly pattern: PatternName
  readonly depth: number
  readonly program: string
  readonly interlaced: boolean
}

/** The parts of a fixture's file name, or `undefined` when the name does not follow the pattern. */
export function parseFixtureName(file: string): FixtureName | undefined {
  const match = /^([a-z-]+)-(\d+)-([a-z]+)(-adam7)?\.png$/.exec(file)
  if (match === null || !Object.hasOwn(PATTERNS, match[1]!)) return undefined
  return {
    pattern: match[1] as PatternName,
    depth: Number(match[2]),
    program: match[3]!,
    interlaced: match[4] !== undefined,
  }
}
