/** One line an engine read. */
export interface OcrLine {
  readonly text: string
  /** In pixels of the image from its top left. */
  readonly box?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  /** From 0 to 1. */
  readonly confidence?: number
}

/** The engines a call reads an image through, as a result names them. */
export const OCR_ENGINES = ["tesseract", "program"] as const

/** One of {@link OCR_ENGINES}. */
export type OcrEngineName = (typeof OCR_ENGINES)[number]

/** Why a run failed: it exited other than 0, ran out of its time, printed more than is kept, or printed what cannot be read. */
export const OCR_FAILURES = ["exit", "time_limit", "output_limit", "output"] as const

/** One of {@link OCR_FAILURES}. */
export type OcrFailure = (typeof OCR_FAILURES)[number]

/**
 * What one run of an engine on one image gave: the lines it read (and the name an engine gave itself, where it
 * does), or why it failed, with the last line the program printed or one sentence on what is wrong with its output.
 * `missing` stands for a program that is not there or cannot be run, which is no failure of one image: the caller
 * reports the engine as missing from the first such run.
 */
export type OcrRun =
  | { readonly lines: readonly OcrLine[]; readonly name?: string }
  | { readonly failure: OcrFailure; readonly detail?: string }
  | { readonly missing: string }
