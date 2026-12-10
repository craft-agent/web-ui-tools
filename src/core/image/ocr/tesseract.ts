import { ToolError, isAbortError, isToolError } from "../../errors"
import type { ExecResult } from "../../exec"
import { lastLine, run } from "../../runner"
import type { ToolContext } from "../../tool"
import { OCR_PROBE_MS, detailOf, runEngine, type OcrRunOptions } from "./run"
import { tesseractPathOf } from "./settings"
import { parseTsv } from "./tsv"
import type { OcrRun } from "./types"

/** The program looked for on `PATH` when the `tesseract_path` setting names none. */
const TESSERACT = "tesseract"
/** What Tesseract is called in messages. */
const NAME = "Tesseract"
/** The variable that says where Tesseract's language data is, which a run passes through. */
const TESSDATA_VARIABLE = "TESSDATA_PREFIX"
/** The variable that holds Tesseract's own threads to the count it is set to. */
const THREADS_VARIABLE = "OMP_THREAD_LIMIT"
/** One thread: a call makes several runs, and none should take every core. */
const ONE_THREAD = "1"
/** How the first line of what `--version` prints names the version. */
const VERSION_LINE = /^tesseract\s+(\S+)/i
/** The separator of the languages of one run. */
const LANGUAGE_SEPARATOR = "+"

/** A Tesseract that answered: the program, its version and the languages it has data for. */
export interface TesseractEngine {
  readonly program: string
  readonly version: string
  readonly languages: readonly string[]
}

/** What asking for Tesseract gave: the engine, or why there is none (the program is not found, cannot be run or answers wrongly). */
export type TesseractProbe = TesseractEngine | { readonly missing: string }

/** The version in what `--version` printed: the token after `tesseract ` on its first line; undefined when it names none. */
export function parseVersion(text: string): string | undefined {
  return VERSION_LINE.exec(text.split(/\r?\n/)[0] ?? "")?.[1]
}

/** The languages in what `--list-langs` printed: every line after the first. */
export function parseLanguages(text: string): string[] {
  return text
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line !== "")
}

/** What a program printed: its standard output, or its standard error when it printed nothing there. */
function printedOf(result: ExecResult): string {
  return result.stdout.trim() === "" ? result.stderr : result.stdout
}

/** Why a question that exited other than 0 failed: its last line, else its exit status. */
function exitDetail(result: ExecResult): string {
  const line = lastLine(result.stderr) ?? lastLine(result.stdout)
  return detailOf(line ?? `${NAME} exited with status ${result.code}.`)
}

/** Asks `program` one question, with no image: its result, or why it could not be asked. */
async function ask(
  program: string,
  question: string,
  env: Readonly<Record<string, string | undefined>>,
  signal: AbortSignal | undefined,
): Promise<ExecResult | { readonly missing: string }> {
  try {
    const result = await run([program, question], { env, name: NAME, signal, timeoutMs: OCR_PROBE_MS })
    return result.code === 0 ? result : { missing: exitDetail(result) }
  } catch (error) {
    if (isAbortError(error) || !isToolError(error)) throw error
    return { missing: detailOf(error.message) }
  }
}

/**
 * Asks Tesseract for its version and its languages: the program of the `tesseract_path` setting, else `tesseract` on the
 * `PATH` of the context's environment. A program that is not found, cannot be run, exits other than 0 or names no
 * version gives `missing` with why, never an error; an abort is rethrown.
 */
export async function probeTesseract(
  ctx: Pick<ToolContext, "options" | "signal" | "runtime">,
): Promise<TesseractProbe> {
  if (ctx.runtime === undefined) {
    throw new ToolError("internal_error", "The entry point did not supply runtime, which OCR needs.")
  }
  const { env } = ctx.runtime
  const program = tesseractPathOf(ctx.options) ?? TESSERACT
  const versionRun = await ask(program, "--version", env, ctx.signal)
  if ("missing" in versionRun) return versionRun
  const version = parseVersion(versionRun.stdout) ?? parseVersion(versionRun.stderr)
  if (version === undefined) return { missing: `${NAME} did not say its version.` }
  const languagesRun = await ask(program, "--list-langs", env, ctx.signal)
  if ("missing" in languagesRun) return languagesRun
  return { program, version, languages: parseLanguages(printedOf(languagesRun)) }
}

/**
 * Runs Tesseract on one image in one page segmentation mode and reads its TSV. Its threads are held to one and
 * `TESSDATA_PREFIX` is passed through. Whether the languages have data is for the caller to ask of `probeTesseract`.
 */
export function runTesseract(
  engine: TesseractEngine,
  image: string,
  mode: number,
  languages: readonly string[],
  options: OcrRunOptions,
): Promise<OcrRun> {
  const argv = [engine.program, image, "stdout", "--psm", String(mode), "-l", languages.join(LANGUAGE_SEPARATOR), "tsv"]
  return runEngine(
    argv,
    { ...options, name: NAME, pass: [TESSDATA_VARIABLE], set: { [THREADS_VARIABLE]: ONE_THREAD } },
    (stdout) => ({ lines: parseTsv(stdout) }),
  )
}
