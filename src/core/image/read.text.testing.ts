import { readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { tempDir } from "../engine/engine.testing"
import type { ToolContext, ToolOptions } from "../tool"
import { acceptanceImage } from "./measure.testing"
import { budget } from "./ocr/budget"
import { fakeOcr, printFixture, type FakeOcr } from "./ocr/ocr.testing"
import { callImage, IMAGE_NAME, readSetup, writePng, type ReadSetup } from "./read.testing"
import { SCRATCH_PREFIX } from "./read/text"
import type { ImageReadInput, ImageReadOutput } from "./schemas"

/** What a fake Tesseract's `--list-langs` prints: three languages. */
const LIST_LANGS = `List of available languages in "/opt/tessdata/" (3):\neng\njpn\nosd\n`

/** The command a fake Tesseract runs for a run it was told nothing about: it reads nothing. */
export const BLANK = printFixture("blank.tsv")

/** The environment's variables of a call, which the fakes are found by. */
type Env = Record<string, string>

/** A call's setup with the engines it can find. */
export interface TextSetup extends ReadSetup {
  readonly env: Env
}

/**
 * A fake program called `name` that answers like Tesseract: `--version` and `--list-langs` as an installed one does, and
 * a run by `runs`, which gives the shell command to run for the key `<image>-<mode>` (`original-3`, `foreground-11`).
 * A run that has no command reads nothing.
 */
export async function fakeTesseract(runs: Readonly<Record<string, string>> = {}, name = "tesseract"): Promise<FakeOcr> {
  const arms = Object.entries(runs).map(([key, command]) => `${key})\n${command}\n;;`)
  return fakeOcr(
    name,
    `case "$1" in
  --version) ${printFixture("version.stdout")} ;;
  --list-langs) printf '${LIST_LANGS}' ;;
  *)
    case "$(basename "$1" .png)-$4" in
${arms.join("\n")}
      *) ${BLANK} ;;
    esac ;;
esac`,
  )
}

/** The shell command that prints `text` as it is. */
export function prints(text: string): string {
  return `cat <<'END_OF_OUTPUT'\n${text}\nEND_OF_OUTPUT`
}

/** The shell command that prints `value` as JSON. */
export function printsJson(value: unknown): string {
  return prints(JSON.stringify(value))
}

/** The Tesseract TSV of one line for each of `lines`, each a single word. */
export function tsvOf(lines: readonly string[]): string {
  const header = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext"
  const rows = lines.map((text, index) => `5\t1\t1\t1\t${index + 1}\t1\t10\t20\t30\t12\t96.5\t${text}`)
  return [header, ...rows].join("\n")
}

/** A call's setup whose programs are found by the `PATH` of `env`, with the image of the acceptance test written as `image.png`. */
export async function textSetup(env: Env): Promise<TextSetup> {
  const setup = await readSetup()
  await writePng(setup.cwd, IMAGE_NAME, acceptanceImage())
  return { ...setup, env }
}

/** The context of a call over `setup`, with the settings `options` and the environment of the setup. */
export function contextOf(setup: TextSetup, options?: ToolOptions): ToolContext {
  return { ...setup.ctx, options, runtime: { cli: "demo-cli", env: setup.env } }
}

/** The result of a `text` call of `image.png` with the given arguments over them, through `invoke`. */
export function callText(ctx: ToolContext, patch: Partial<ImageReadInput> = {}): Promise<ImageReadOutput> {
  return callImage(ctx, { method: "text", path: IMAGE_NAME, ...patch })
}

/** The names of the scratch directories under the system's temporary directory. */
export async function scratchDirs(): Promise<string[]> {
  return (await readdir(tmpdir())).filter((name) => name.startsWith(SCRATCH_PREFIX)).sort()
}

/** An environment that finds no program at all. */
export async function emptyEnv(): Promise<Env> {
  return { PATH: await tempDir() }
}

/** Makes the call's clock give `times` in turn, and the last one from then on; `restoreBudget` puts the real one back. */
export function useBudgetTimes(times: readonly number[]): void {
  let next = 0
  budget.now = () => times[Math.min(next++, times.length - 1)]!
}

/** The real clock of the call's budget. */
export function restoreBudget(): void {
  budget.now = () => Date.now()
}
