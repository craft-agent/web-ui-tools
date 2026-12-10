import type { ToolContext } from "../../tool"
import type { ImageNotRun } from "../schemas"
import { probeTesseract, type TesseractEngine } from "./tesseract"

/** The separator of the names in the detail of a language that has no data. */
const NAME_SEPARATOR = ", "

/** The engines of a call that can run, and why the others cannot. */
export interface Engines {
  /** The environment the engines' programs are run in. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** Tesseract, when it answered and has data for every language asked for. */
  readonly tesseract?: TesseractEngine
  /** The program the `ocr_program` setting names, when the setting is set; whether it can be run is found by running it. */
  readonly program?: string
  /** What did not run: Tesseract when it is missing or lacks a language. */
  readonly notRun: readonly ImageNotRun[]
}

/** Whether the call has an engine to run. */
export function canRun(engines: Engines): boolean {
  return engines.tesseract !== undefined || engines.program !== undefined
}

/**
 * Asks Tesseract what it is and has, and takes the program of the setting as the second engine. Tesseract that is not
 * there is one `engine_missing` entry; one without data for a language asked for is one `language_missing` entry naming
 * the languages it lacks, and none of its runs happen.
 */
export async function chooseEngines(
  ctx: Pick<ToolContext, "options" | "signal" | "runtime">,
  languages: readonly string[],
  program: string | undefined,
): Promise<Engines> {
  const probe = await probeTesseract(ctx)
  const env = ctx.runtime!.env
  const second = program === undefined ? {} : { program }
  if ("missing" in probe) {
    return { env, ...second, notRun: [{ engine: "tesseract", reason: "engine_missing", detail: probe.missing }] }
  }
  const lacking = languages.filter((language) => !probe.languages.includes(language))
  if (lacking.length > 0) {
    return {
      env,
      ...second,
      notRun: [{ engine: "tesseract", reason: "language_missing", detail: lacking.join(NAME_SEPARATOR) }],
    }
  }
  return { env, tesseract: probe, ...second, notRun: [] }
}
