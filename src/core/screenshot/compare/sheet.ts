import type { PngImage } from "../../png/decode"
import { LABEL_HEIGHT, paintLabelRow } from "./label"
import { markRow, rectangleOf, type Rectangle } from "./pixels"

/** The pixels around the sheet, and the same between two panels. */
const MARGIN = 16

/** The rows above each panel for its name. */
const STRIP_HEIGHT = 24

/** The rows between the top of a strip and its name. */
const LABEL_TOP = 4

/** About how many bytes of rows go to `write` at once. */
const BAND_BYTES = 1_048_576

/** The panels left to right, by the name written above each. */
const PANEL_NAMES = ["baseline", "current", "difference"] as const

/** The color of the sheet's background (RGB). */
const BACKGROUND = [236, 236, 236] as const

/** The color of the names (RGB). */
const LETTERS = [34, 34, 34] as const

/** The color of a changed pixel in the difference panel (RGB). */
const CHANGED = [230, 0, 60] as const

/** The two greys of the hatching where an image has no pixel, picked by `((x + y) >> 2) & 1`. */
const HATCH_SHADES = [200, 224] as const

/** The weight of red in a grey, out of 256. */
const GREY_RED = 77

/** The weight of green in a grey, out of 256. */
const GREY_GREEN = 150

/** The weight of blue in a grey, out of 256. */
const GREY_BLUE = 29

/** The right shift that leaves a quarter of a grey's distance from white in the difference panel. */
const FADE_SHIFT = 2

/** The size of the image composed for a pair. */
export interface SheetSize {
  readonly width: number
  readonly height: number
}

/** What composing a sheet works from, none of it proportional to the rectangle but the images. */
interface Frame {
  readonly baseline: PngImage
  readonly current: PngImage
  readonly threshold: number
  readonly rectangle: Rectangle
  /** One row of the sheet with nothing on it but the background. */
  readonly blank: Uint8Array
  /** The changed pixels of the row being painted, as `markRow` leaves them. */
  readonly mask: Uint8Array
}

/** The size of the image composed for a pair whose rectangle is `rectangle`. */
export function sheetSize(rectangle: Rectangle): SheetSize {
  return {
    width: rectangle.width * PANEL_NAMES.length + MARGIN * (PANEL_NAMES.length + 1),
    height: rectangle.height + MARGIN * 2 + STRIP_HEIGHT,
  }
}

/** The pixel at which panel `index` starts in a row of the sheet. */
function panelLeft(rectangle: Rectangle, index: number): number {
  return MARGIN + index * (rectangle.width + MARGIN)
}

/** Writes a pixel of `color` into `row` at `at`. */
function putColor(row: Uint8Array, at: number, color: readonly [number, number, number]): void {
  row[at] = color[0]
  row[at + 1] = color[1]
  row[at + 2] = color[2]
}

/** Writes a grey pixel of `shade` into `row` at `at`. */
function putGrey(row: Uint8Array, at: number, shade: number): void {
  row[at] = shade
  row[at + 1] = shade
  row[at + 2] = shade
}

/** Writes the pixel at byte `from` of `rgba` into `row` at `at`, composited over white by its alpha. */
function putOverWhite(row: Uint8Array, at: number, rgba: Uint8Array, from: number): void {
  const alpha = rgba[from + 3]!
  if (alpha === 255) {
    row[at] = rgba[from]!
    row[at + 1] = rgba[from + 1]!
    row[at + 2] = rgba[from + 2]!
    return
  }
  // The sum is a whole number, and a store into a byte array drops the fraction of the division.
  const behind = 255 * (255 - alpha) + 127
  row[at] = (rgba[from]! * alpha + behind) / 255
  row[at + 1] = (rgba[from + 1]! * alpha + behind) / 255
  row[at + 2] = (rgba[from + 2]! * alpha + behind) / 255
}

/** Writes the pixel at `from` in `row` into `row` at `at` as a grey faded toward white. */
function putFaded(row: Uint8Array, at: number, from: number): void {
  const grey = (GREY_RED * row[from]! + GREY_GREEN * row[from + 1]! + GREY_BLUE * row[from + 2]!) >> 8
  putGrey(row, at, 255 - ((255 - grey) >> FADE_SHIFT))
}

/** Writes the hatching of pixel (`x`, `y`) of a panel into `row` at `at`. */
function putHatch(row: Uint8Array, at: number, x: number, y: number): void {
  putGrey(row, at, HATCH_SHADES[((x + y) >> 2) & 1]!)
}

/** Paints row `y` of the three panels into `row`. */
function paintPanels(frame: Frame, y: number, row: Uint8Array): void {
  const { baseline, current, mask, rectangle } = frame
  markRow(baseline, current, y, frame.threshold, mask)
  const baselineCovers = y < baseline.header.height ? baseline.header.width : 0
  const currentCovers = y < current.header.height ? current.header.width : 0
  const baselineFirst = y * baseline.header.width * 4
  const currentFirst = y * current.header.width * 4
  const baselineAt = panelLeft(rectangle, 0) * 3
  const currentAt = panelLeft(rectangle, 1) * 3
  const differenceAt = panelLeft(rectangle, 2) * 3
  for (let x = 0; x < rectangle.width; x++) {
    const byte = x * 3
    if (x < baselineCovers) putOverWhite(row, baselineAt + byte, baseline.rgba, baselineFirst + x * 4)
    else putHatch(row, baselineAt + byte, x, y)
    if (x < currentCovers) putOverWhite(row, currentAt + byte, current.rgba, currentFirst + x * 4)
    else putHatch(row, currentAt + byte, x, y)
    if (mask[x] === 1) putColor(row, differenceAt + byte, CHANGED)
    else if (x < currentCovers) putFaded(row, differenceAt + byte, currentAt + byte)
    else putHatch(row, differenceAt + byte, x, y)
  }
}

/** Paints row `r` of the sheet into `row`. */
function paintRow(frame: Frame, r: number, row: Uint8Array): void {
  row.set(frame.blank)
  const stripTop = MARGIN
  const panelTop = stripTop + STRIP_HEIGHT
  const labelRow = r - stripTop - LABEL_TOP
  if (labelRow >= 0 && labelRow < LABEL_HEIGHT) {
    PANEL_NAMES.forEach((name, index) => {
      paintLabelRow(name, labelRow, row, panelLeft(frame.rectangle, index), frame.rectangle.width, LETTERS)
    })
  }
  if (r >= panelTop && r < panelTop + frame.rectangle.height) paintPanels(frame, r - panelTop, row)
}

/** A row of `width` pixels in the background color. */
function blankRow(width: number): Uint8Array {
  const row = new Uint8Array(width * 3)
  for (let at = 0; at < row.length; at += 3) putColor(row, at, BACKGROUND)
  return row
}

/**
 * Composes the image of a pair, top to bottom, as 8-bit RGB rows handed to `write` in bands.
 * The buffer handed to `write` is reused once its promise settles.
 */
export async function composeSheet(
  baseline: PngImage,
  current: PngImage,
  threshold: number,
  write: (rows: Uint8Array) => Promise<void>,
): Promise<void> {
  const rectangle = rectangleOf(baseline.header, current.header)
  const size = sheetSize(rectangle)
  const frame: Frame = {
    baseline,
    current,
    threshold,
    rectangle,
    blank: blankRow(size.width),
    mask: new Uint8Array(rectangle.width),
  }
  const rowBytes = size.width * 3
  const bandRows = Math.max(1, Math.floor(BAND_BYTES / rowBytes))
  const band = new Uint8Array(Math.min(bandRows, size.height) * rowBytes)
  for (let top = 0; top < size.height; top += bandRows) {
    const count = Math.min(bandRows, size.height - top)
    for (let i = 0; i < count; i++) paintRow(frame, top + i, band.subarray(i * rowBytes, (i + 1) * rowBytes))
    await write(band.subarray(0, count * rowBytes))
  }
}
