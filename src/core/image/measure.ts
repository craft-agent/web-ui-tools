import { shareOf } from "../share"
import { alphaRangeOf } from "./measure/alpha"
import { ColorIndex, type ColorTally } from "./measure/colors"
import { colorDiffers, differsFrom, foregroundMask } from "./measure/foreground"
import { describePart, type PartFrame } from "./measure/part"
import { labelListedPixels, scanRegions } from "./measure/regions"
import { BYTES_PER_PIXEL, CHANNEL_MAX, colorOf, rgbaAt, rgbaOfKey, type Rgba } from "./measure/rgba"
import type { Corner, Measures, NotRun, Part, SharedColor } from "./measure/types"

export type {
  AlphaRange,
  Box,
  Color,
  CountedColor,
  Corner,
  Margins,
  Measures,
  NotRun,
  Offset,
  Part,
  Sampling,
  SharedColor,
} from "./measure/types"

/** The most colors a measure lists. */
export const MAX_COLORS = 8

/** The most regions a measure lists. */
export const MAX_REGIONS = 20

/** The gap of the grid that groups the foreground, when a caller gives none. */
export const DEFAULT_GAP = 16

/** The largest gap a caller may give. */
export const MAX_GAP = 256

/** The largest tolerance, and the largest value of a channel. */
export const MAX_TOLERANCE = CHANNEL_MAX

/** What a caller chooses about a measure. */
export interface MeasureOptions {
  /** Whole, 0 to 255; 0 when absent. */
  readonly tolerance?: number
  /** Whole, 1 to 256; `DEFAULT_GAP` when absent. */
  readonly gap?: number
  /** From 1 to 21; absent, no ratio is compared. */
  readonly minContrast?: number
  /** In pixels, from 0; absent, no offset is compared. */
  readonly centerTolerance?: number
}

/** The pixels of an image: 8-bit RGBA, row by row from the top, `width * height * 4` bytes. */
export interface MeasuredImage {
  readonly width: number
  readonly height: number
  readonly rgba: Uint8Array
}

/** The parts of the foreground: the whole, the regions listed and how many regions there are. */
interface ForegroundParts {
  readonly foreground: Part
  readonly regions: readonly Part[]
  readonly count: number
}

/** The foreground of an image that has none. */
const NO_FOREGROUND: Part = {
  pixels: 0,
  share: 0,
  box: null,
  margins: null,
  offset: null,
  color: null,
  contrast: null,
}

/** What the foreground is told apart by: the image's pixels, the foreground's mask and the tolerance of it. */
interface ForegroundInput {
  readonly rgba: Uint8Array
  readonly mask: Uint8Array
  readonly pixels: number
  readonly tolerance: number
  readonly gap: number
  /** The index of every pixel of the image by color, made on `scratch`. */
  readonly index: ColorIndex
  readonly scratch: Uint16Array
}

/**
 * The foreground as a whole and its listed regions, described against `frame`. `mask` is relabeled and `scratch`
 * is overwritten.
 */
function describeForeground(input: ForegroundInput, frame: PartFrame): ForegroundParts {
  const { rgba, mask, scratch } = input
  const scan = scanRegions(mask, frame.width, frame.height, input.gap, MAX_REGIONS)
  // A pixel is foreground by its color alone, so the foreground's most common color is the most common one
  // of the whole image that differs from the background.
  const [foregroundColor = null] = input.index.top(0, 1, (key) =>
    colorDiffers(rgbaOfKey(key), frame.background, input.tolerance),
  ).top
  labelListedPixels(scan, mask)
  const regionTallies = new ColorIndex(rgba, scan.listed.length, scratch, mask)
  return {
    foreground: describePart({ pixels: input.pixels, box: scan.box, color: foregroundColor }, frame),
    regions: scan.listed.map((region, group) =>
      describePart(
        { pixels: region.pixels, box: region.box, color: regionTallies.top(group, 1).top[0] ?? null },
        frame,
      ),
    ),
    count: scan.count,
  }
}

/** The pixel at `x`, `y` as a corner: its color, and whether it is no foreground. */
function cornerAt(image: MeasuredImage, x: number, y: number, background: Rgba, tolerance: number): Corner {
  const offset = (y * image.width + x) * BYTES_PER_PIXEL
  return {
    ...colorOf(rgbaAt(image.rgba, offset)),
    background: !differsFrom(image.rgba, offset, background, tolerance),
  }
}

/** The ratios that were not given: one entry that counts them, or none. */
function notRunOf(parts: readonly Part[]): NotRun[] {
  const count = parts.filter((part) => part.color !== null && part.contrast === null).length
  return count === 0 ? [] : [{ measure: "contrast", reason: "not_opaque", count }]
}

/** The background of an image: the first of its most common colors, `top`, which the foreground is told apart from. */
function backgroundOf(top: readonly ColorTally[]): Rgba {
  return rgbaOfKey(top[0]!.key)
}

/** The background of the image whose pixels are `rgba`: its most common color, the one `measurePixels` tells the foreground from. */
export function backgroundOfPixels(rgba: Uint8Array): Rgba {
  return backgroundOf(new ColorIndex(rgba, 1, new Uint16Array(rgba.length >> 2)).top(0, 1).top)
}

/** What an image's pixels hold, with every pixel read. */
export function measurePixels(image: MeasuredImage, options: MeasureOptions = {}): Measures {
  const { width, height, rgba } = image
  const pixels = width * height
  const tolerance = options.tolerance ?? 0
  const gap = options.gap ?? DEFAULT_GAP
  const scratch = new Uint16Array(pixels)
  const index = new ColorIndex(rgba, 1, scratch)
  const everything = index.top(0, MAX_COLORS)
  const colors: SharedColor[] = everything.top.map((tally) => ({
    ...colorOf(rgbaOfKey(tally.key)),
    pixels: tally.pixels,
    share: shareOf(tally.pixels, pixels),
  }))
  const background = backgroundOf(everything.top)
  const { mask, pixels: foregroundPixels } = foregroundMask(rgba, background, tolerance)
  const frame: PartFrame = {
    width,
    height,
    background,
    thresholds: { minContrast: options.minContrast, centerTolerance: options.centerTolerance },
  }
  const parts =
    foregroundPixels === 0
      ? { foreground: NO_FOREGROUND, regions: [], count: 0 }
      : describeForeground({ rgba, mask, pixels: foregroundPixels, tolerance, gap, index, scratch }, frame)
  const cut = parts.count - parts.regions.length
  return {
    sampling: {
      pixels: "all",
      tolerance,
      gap,
      ...(options.minContrast === undefined ? {} : { min_contrast: options.minContrast }),
      ...(options.centerTolerance === undefined ? {} : { center_tolerance: options.centerTolerance }),
    },
    colors,
    background: colors[0]!,
    corners: {
      top_left: cornerAt(image, 0, 0, background, tolerance),
      top_right: cornerAt(image, width - 1, 0, background, tolerance),
      bottom_left: cornerAt(image, 0, height - 1, background, tolerance),
      bottom_right: cornerAt(image, width - 1, height - 1, background, tolerance),
    },
    foreground: parts.foreground,
    regions: parts.regions,
    alpha: alphaRangeOf(rgba),
    counts: { pixels, colors: everything.distinct, foreground: foregroundPixels, regions: parts.count },
    not_run: notRunOf([parts.foreground, ...parts.regions]),
    ...(cut > 0 ? { cut: { regions: cut } } : {}),
  }
}
