import { cut, isRecord } from "../../describe"
import { OcrOutputError, runEngine, type OcrReading, type OcrRunOptions } from "./run"
import type { OcrLine, OcrRun } from "./types"

/** What the program a setting names is called in messages. */
const NAME = "The OCR program"
/** The code point budget of the name a program gives itself, including an ellipsis when cut. */
const MAX_NAME = 40
/** The decimals a confidence is kept to, as a factor. */
const CONFIDENCE_FACTOR = 1000

type Box = NonNullable<OcrLine["box"]>

/** Whether a value is a finite number of at least 0. */
function isSize(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
}

/** The box a line gives, in whole pixels; refuses one that is no box. */
function boxOf(value: unknown, index: number): Box {
  if (!isRecord(value) || ![value.x, value.y, value.width, value.height].every(isSize)) {
    throw new OcrOutputError(`The box of line ${index} is not four numbers of at least 0: x, y, width and height.`)
  }
  const { x, y, width, height } = value as Record<keyof Box, number>
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

/** The confidence a line gives, to three decimals; refuses one that is no number from 0 to 1. */
function confidenceOf(value: unknown, index: number): number {
  if (typeof value !== "number" || !(value >= 0 && value <= 1)) {
    throw new OcrOutputError(`The confidence of line ${index} is not a number from 0 to 1.`)
  }
  return Math.round(value * CONFIDENCE_FACTOR) / CONFIDENCE_FACTOR
}

/** The line an entry of `lines` gives, or none when its text is only white space; refuses an entry that is no line. */
function lineOf(entry: unknown, index: number): OcrLine | undefined {
  if (!isRecord(entry) || typeof entry.text !== "string") {
    throw new OcrOutputError(`Line ${index} is not an object with a text.`)
  }
  if (entry.text.trim() === "") return undefined
  return {
    text: entry.text,
    ...(entry.box !== undefined && { box: boxOf(entry.box, index) }),
    ...(entry.confidence !== undefined && { confidence: confidenceOf(entry.confidence, index) }),
  }
}

/** The reading a program's standard output holds: one JSON object with `lines` and, if it likes, a `name`. */
function readOutput(stdout: string): OcrReading {
  let json: unknown
  try {
    json = JSON.parse(stdout)
  } catch {
    throw new OcrOutputError("The output is not JSON.")
  }
  if (!isRecord(json) || !Array.isArray(json.lines)) {
    throw new OcrOutputError("The output is not one object with a lines array.")
  }
  if (json.name !== undefined && typeof json.name !== "string") throw new OcrOutputError("The name is not a string.")
  const lines = (json.lines as unknown[]).flatMap((entry, index) => lineOf(entry, index) ?? [])
  const name = json.name?.trim()
  return { lines, ...(name !== undefined && name !== "" && { name: cut(name, MAX_NAME) }) }
}

/**
 * Runs the program a setting names on one image, handed to it as its one argument, and reads the JSON object it prints:
 * `lines`, each with a `text` and where it has them a `confidence` from 0 to 1 and a `box` in pixels, and a `name`.
 * Other keys are ignored and a line whose text is only white space is dropped. A program that is not found or cannot
 * be run gives `missing`, so a caller can report the engine as missing from the first such run.
 */
export function runOcrProgram(program: string, image: string, options: OcrRunOptions): Promise<OcrRun> {
  return runEngine([program, image], { ...options, name: NAME }, readOutput)
}
