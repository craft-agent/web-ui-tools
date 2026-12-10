import { lstat, mkdir, readdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tempDir } from "../../engine/engine.testing"
import type { PngImage } from "../../png/decode"
import type { ToolContext, ToolOptions } from "../../tool"
import { flatImage, pngBytesOf, type Pixel } from "./compare.testing"
import { budget } from "./run"
import type { ScreenshotCompareInput } from "./schemas"

/** A comparison call's setup: a working directory that holds `baseline` and `current`, and an output directory that is not made yet. */
export interface CompareSetup {
  readonly cwd: string
  readonly baseline: string
  readonly current: string
  readonly outputDir: string
  readonly stateDir: string
  readonly ownDir: string
  readonly ctx: ToolContext & { outputDir: string }
}

/** White, the color of an image that is left as it was. */
export const WHITE: Pixel = [255, 255, 255, 255]

/** Red, the color that tells a changed image from a white one. */
export const RED: Pixel = [230, 0, 60, 255]

/** A call's setup over real temporary directories. */
export async function compareSetup(options: ToolOptions | undefined = undefined): Promise<CompareSetup> {
  const cwd = await tempDir()
  const baseline = join(cwd, "baseline")
  const current = join(cwd, "current")
  await mkdir(baseline)
  await mkdir(current)
  const outputDir = join(await tempDir(), "out")
  const stateDir = await tempDir()
  const ownDir = await tempDir()
  return { cwd, baseline, current, outputDir, stateDir, ownDir, ctx: { cwd, outputDir, stateDir, ownDir, options } }
}

/** The arguments of a call that compares `current` with `baseline`, which the working directory holds, with the given ones over them. */
export function compareArgs(patch: Partial<ScreenshotCompareInput> = {}): ScreenshotCompareInput {
  return { baseline_dir: "baseline", current_dir: "current", ...patch }
}

/** Writes `image` as the PNG file `name` in `dir`. */
export async function writeShot(dir: string, name: string, image: PngImage): Promise<void> {
  await writeFile(join(dir, name), await pngBytesOf(image))
}

/** Writes a flat image of `width` by `height` in `color` as `name` in each of the directories. */
export async function writeBoth(
  dirs: readonly string[],
  name: string,
  width = 4,
  height = 3,
  color = WHITE,
): Promise<void> {
  for (const dir of dirs) await writeShot(dir, name, flatImage(width, height, color))
}

/** Every entry of a directory with its size and modification time, so a test can tell that nothing in it changed. */
export async function snapshotOf(dir: string): Promise<string> {
  const entries = await Promise.all(
    (await readdir(dir)).sort().map(async (name) => {
      const info = await lstat(join(dir, name))
      return [name, info.size, info.mtimeMs]
    }),
  )
  return JSON.stringify(entries)
}

/** Makes the call's budget clock give `times` in turn, and the last one from then on; `restoreBudget` puts the real one back. */
export function useBudgetTimes(times: readonly number[]): void {
  let next = 0
  budget.now = () => times[Math.min(next++, times.length - 1)]!
}

/** The real budget clock. */
export function restoreBudget(): void {
  budget.now = () => Date.now()
}
