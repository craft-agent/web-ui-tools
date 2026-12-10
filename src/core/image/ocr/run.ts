import { cut } from "../../describe"
import { isAbortError, isToolError, type ToolError } from "../../errors"
import type { ExecResult } from "../../exec"
import { lastLine, run, type RunOptions } from "../../runner"
import type { OcrLine, OcrRun } from "./types"

/** How long one run of an engine may take, in milliseconds. */
export const OCR_RUN_MS = 60_000
/** How many bytes of each output a run keeps: 4 MiB. */
export const OCR_OUTPUT_BYTES = 4_194_304
/** How long a question to an engine, such as its version, may take, in milliseconds. */
export const OCR_PROBE_MS = 15_000
/** The page segmentation modes Tesseract reads each image in: automatic and sparse text. */
export const OCR_MODES = [3, 11] as const

/** One of {@link OCR_MODES}. */
export type OcrMode = (typeof OCR_MODES)[number]

/** The code point budget of a detail, including an ellipsis when cut. */
const MAX_DETAIL = 200

/** What a call of an engine is given beside its program and its image. */
export interface OcrRunOptions {
  /** The environment the program's variables are read from. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** The call's scratch directory, which the program runs in. */
  readonly dir: string
  readonly signal?: AbortSignal
  /** The run's time limit in milliseconds: `OCR_RUN_MS` when left out; a caller whose call is nearly out of time gives less. */
  readonly timeoutMs?: number
  /** The most bytes of each output the run keeps: `OCR_OUTPUT_BYTES` when left out; only a test gives another. */
  readonly maxOutputBytes?: number
}

/** What a program printed, read: its lines, and the name it gave itself. */
export interface OcrReading {
  readonly lines: readonly OcrLine[]
  readonly name?: string
}

/** What a reader of a program's output throws for output it cannot read: its message is one sentence on what is wrong. */
export class OcrOutputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "OcrOutputError"
  }
}

/** `text` cut to the budget of a detail. */
export function detailOf(text: string): string {
  return cut(text, MAX_DETAIL)
}

/** Whether the error is the runner's for a program that outlived its time. */
function isTimeLimit(error: ToolError): boolean {
  return error.details?.timeout_seconds !== undefined
}

/** Whether the error is the runner's for a program that printed more than it keeps. */
function isOutputLimit(error: ToolError): boolean {
  return error.details?.limit_bytes !== undefined
}

/**
 * The outcome the runner's error stands for: the time or the output limit, or a program that is not there or cannot be
 * run. An abort and any error that is no `ToolError` are rethrown.
 */
export function outcomeOfError(error: unknown): Exclude<OcrRun, { lines: unknown }> {
  if (isAbortError(error) || !isToolError(error)) throw error
  if (isTimeLimit(error)) return { failure: "time_limit" }
  if (isOutputLimit(error)) return { failure: "output_limit" }
  return { missing: detailOf(error.message) }
}

/**
 * Runs an OCR program in the call's scratch directory and tells how it went: its reading when it exits 0 and prints
 * what `read` takes, else why not. What it printed on standard error decides nothing for a run that exits 0.
 */
export async function runEngine(
  argv: readonly string[],
  options: OcrRunOptions & Pick<RunOptions, "name" | "pass" | "set">,
  read: (stdout: string) => OcrReading,
): Promise<OcrRun> {
  let result: ExecResult
  try {
    result = await run(argv, {
      env: options.env,
      name: options.name,
      pass: options.pass,
      set: options.set,
      cwd: options.dir,
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? OCR_RUN_MS,
      maxOutputBytes: options.maxOutputBytes ?? OCR_OUTPUT_BYTES,
    })
  } catch (error) {
    return outcomeOfError(error)
  }
  if (result.code !== 0) {
    const line = lastLine(result.stderr) ?? lastLine(result.stdout)
    return { failure: "exit", ...(line !== undefined && { detail: detailOf(line) }) }
  }
  try {
    return read(result.stdout)
  } catch (error) {
    if (error instanceof OcrOutputError) return { failure: "output", detail: detailOf(error.message) }
    throw error
  }
}
