import { abortError } from "../../exec"
import type { ImageFailedRun, ImageNotRun, ImageReading } from "../schemas"
import { timeLeft } from "./budget"
import type { Engines } from "./engines"
import { FOREGROUND, ORIGINAL, type OcrImageName } from "./images"
import { runOcrProgram } from "./program"
import { OCR_MODES, OCR_RUN_MS, type OcrMode, type OcrRunOptions } from "./run"
import { runTesseract } from "./tesseract"
import type { OcrEngineName, OcrRun } from "./types"

/** What the runs of a call gave: each that read, each that failed, and each that did not run. */
export interface Runs {
  readonly readings: ImageReading[]
  readonly failed: ImageFailedRun[]
  readonly notRun: ImageNotRun[]
}

/** What a call hands its runs: the engines, the images written to the scratch directory by name, and the call's own bounds. */
export interface RunInput {
  readonly engines: Engines
  readonly languages: readonly string[]
  /** The path of each image the call wrote. */
  readonly images: Readonly<Partial<Record<OcrImageName, string>>>
  /** The scratch directory the programs run in. */
  readonly dir: string
  readonly signal?: AbortSignal
  /** When the call began, by the clock of {@link timeLeft}. */
  readonly started: number
}

/** One run to make: an engine on an image, and for Tesseract the page segmentation mode. */
interface Job {
  readonly engine: OcrEngineName
  readonly image: OcrImageName
  readonly mode?: OcrMode
}

/** The images in the order they are read. */
const IMAGE_ORDER = [ORIGINAL, FOREGROUND] as const

/**
 * The runs of a call in order: Tesseract on each image in each mode, the original first, then the program on each
 * image. An engine that cannot run and an image that was not written have none.
 */
function jobsOf({ engines, images }: Pick<RunInput, "engines" | "images">): Job[] {
  const present = IMAGE_ORDER.filter((name) => images[name] !== undefined)
  const tesseract =
    engines.tesseract === undefined
      ? []
      : present.flatMap((image) => OCR_MODES.map((mode): Job => ({ engine: "tesseract", image, mode })))
  const program = engines.program === undefined ? [] : present.map((image): Job => ({ engine: "program", image }))
  return [...tesseract, ...program]
}

/** The fields of an entry that name a run: its engine, its image and, for Tesseract, its mode. */
function nameOf({ engine, image, mode }: Job): Pick<Job, "engine" | "image" | "mode"> {
  return { engine, image, ...(mode !== undefined && { mode }) }
}

/** Makes one run of the call: the engine's program on the job's image, given at most `timeoutMs`. */
function runJob(job: Job, input: RunInput, timeoutMs: number): Promise<OcrRun> {
  const { engines, languages, images, dir, signal } = input
  const options: OcrRunOptions = { env: engines.env, dir, signal, timeoutMs }
  const image = images[job.image]!
  return job.engine === "tesseract"
    ? runTesseract(engines.tesseract!, image, job.mode!, languages, options)
    : runOcrProgram(engines.program!, image, options)
}

/**
 * Makes the runs of a call one after another, each given the smaller of {@link OCR_RUN_MS} and the time the call has
 * left. A run that cannot start in time, and every run after it, is not run with `time_limit`. An engine whose first run
 * finds its program missing is one `engine_missing` entry and its other runs are skipped. An abort rejects the call.
 */
export async function makeRuns(input: RunInput): Promise<Runs> {
  const { engines, signal, started } = input
  const runs: Runs = { readings: [], failed: [], notRun: [] }
  const missing = new Set<OcrEngineName>()
  let timedOut = false
  for (const job of jobsOf(input)) {
    if (signal?.aborted) throw abortError(signal)
    if (missing.has(job.engine)) continue
    const left: number = timedOut ? 0 : timeLeft(started)
    timedOut = left <= 0
    if (timedOut) {
      runs.notRun.push({ ...nameOf(job), reason: "time_limit" })
      continue
    }
    const run = await runJob(job, input, Math.min(OCR_RUN_MS, left))
    if ("lines" in run) {
      runs.readings.push({
        ...nameOf(job),
        ...(run.name !== undefined && { name: run.name }),
        ...(job.engine === "tesseract" && { version: engines.tesseract!.version }),
        lines: [...run.lines],
      })
    } else if ("failure" in run) {
      runs.failed.push({
        ...nameOf(job),
        reason: run.failure,
        ...(run.detail !== undefined && { detail: run.detail }),
      })
    } else {
      missing.add(job.engine)
      runs.notRun.push({ engine: job.engine, reason: "engine_missing", detail: run.missing })
    }
  }
  return runs
}
