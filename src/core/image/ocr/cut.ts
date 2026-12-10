import { Buffer } from "node:buffer"
import { MAX_NOT_RUN, MAX_RESULT_BYTES } from "../../page/limits"
import type { ImageReadOutput, ImageReading } from "../schemas"
import type { OcrLine } from "./types"

/** The most lines one reading keeps. */
export const MAX_READING_LINES = 200
/** The most characters of text, counted in code points over its lines, one reading keeps. */
export const MAX_READING_CHARACTERS = 4_000

/** The JSON bytes of a value. */
function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8")
}

/** The JSON bytes of the commas between `count` entries of a list. */
function gapBytes(count: number): number {
  return Math.max(count - 1, 0)
}

/** The JSON bytes of the `cut` key a result gets when `left` lines were left out, with the comma before it. */
function cutBytes(left: number): number {
  return left === 0 ? 0 : Buffer.byteLength(`,"cut":${JSON.stringify({ lines: left })}`)
}

/** How many lines of a reading are kept within {@link MAX_READING_LINES} lines and {@link MAX_READING_CHARACTERS} characters: the longest start of the reading that fits. */
function withinLimits(lines: readonly OcrLine[]): number {
  let characters = 0
  let kept = 0
  for (const line of lines) {
    characters += Array.from(line.text).length
    if (kept === MAX_READING_LINES || characters > MAX_READING_CHARACTERS) break
    kept++
  }
  return kept
}

/** The place of the reading that keeps the most lines, the first on a tie. */
function fullest(kept: readonly number[]): number {
  return kept.indexOf(Math.max(...kept))
}

/**
 * The result of `text` cut to what a reading keeps and to the byte budget of {@link MAX_RESULT_BYTES} of JSON.
 * `result` is whole, with no `cut`. A reading keeps at most {@link MAX_READING_LINES} lines and
 * {@link MAX_READING_CHARACTERS} characters, the lines past either left out from the end; then, until the result
 * fits, the last line of the reading with the most lines goes, the first on a tie. `not_run` keeps its first
 * {@link MAX_NOT_RUN} entries. `cut.lines` counts every line left out, and `cut` is present only when there is one.
 * No step serializes the result again: each line's own size is counted once.
 */
export function cutReadings(result: ImageReadOutput): ImageReadOutput {
  const readings: readonly ImageReading[] = result.readings ?? []
  const notRun = result.not_run.slice(0, MAX_NOT_RUN)
  const kept = readings.map(({ lines }) => withinLimits(lines))
  const sizes = readings.map(({ lines }, place) => lines.slice(0, kept[place]).map(bytesOf))
  const shellBytes = bytesOf({
    ...result,
    readings: readings.map((reading) => ({ ...reading, lines: [] })),
    not_run: notRun,
  })
  const lineBytes = sizes.map((each) => each.reduce((sum, size) => sum + size, 0))
  const total = readings.reduce((sum, { lines }) => sum + lines.length, 0)
  const left = () => total - kept.reduce((sum, count) => sum + count, 0)
  const fits = (): boolean => {
    const body = kept.reduce((sum, count, place) => sum + lineBytes[place]! + gapBytes(count), 0)
    return shellBytes + body + cutBytes(left()) <= MAX_RESULT_BYTES
  }
  while (!fits() && Math.max(0, ...kept) > 0) {
    const place = fullest(kept)
    kept[place]! -= 1
    lineBytes[place]! -= sizes[place]![kept[place]!]!
  }
  const lost = left()
  return {
    ...result,
    readings: readings.map((reading, place) => ({ ...reading, lines: reading.lines.slice(0, kept[place]) })),
    not_run: notRun,
    ...(lost > 0 && { cut: { lines: lost } }),
  }
}
