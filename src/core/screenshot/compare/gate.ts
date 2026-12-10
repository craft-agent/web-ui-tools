import { join, resolve } from "node:path"
import { ToolError } from "../../errors"
import { isWithinPlanned } from "../../paths"
import { requireReadableDir } from "../../readable"
import type { ToolContext } from "../../tool"
import { COMPARISONS_FOLDER, checkOutputDir, requireOutputDir } from "../folder"
import { screenshotNames, type Side } from "./names"
import type { ScreenshotCompareInput } from "./schemas"
import { thresholdOf } from "./threshold"

/** What a call that the gate lets in works on. */
export interface ResolvedCompare {
  readonly outputDir: string
  /** The real path of the baseline directory. */
  readonly baselineDir: string
  /** The real path of the current directory. */
  readonly currentDir: string
  /** The names of the baseline directory, sorted. */
  readonly baselineNames: readonly string[]
  /** The names of the current directory, sorted. */
  readonly currentNames: readonly string[]
  readonly threshold: number
}

/** Refuses a directory that is `folder` or holds it: a comparison saves into `folder`, and a directory that holds it would be written into. */
async function refuseSavingFolder(folder: string, dir: string, side: Side): Promise<void> {
  let holds: boolean
  try {
    holds = await isWithinPlanned(folder, dir)
  } catch (cause) {
    throw new ToolError("internal_error", "The directories could not be checked.", { cause })
  }
  if (holds) {
    throw new ToolError(
      "invalid_argument",
      `The ${side} directory is the folder a comparison saves into, or holds it. Name the directory that holds the screenshots.`,
    )
  }
}

/**
 * Refuses a call no approval may let run, in this order: the output directory the context gives, the baseline and
 * the current directory (each one a call may read), the output directory against the directories the tools keep
 * their own files in, two directories that are one, a directory that is or holds the folder comparisons are saved
 * into, a directory with more names than a comparison takes, and a bad `compare_threshold` setting. Gives what the
 * call works on, by real path. Throws ToolError.
 */
export async function resolveCompare(args: ScreenshotCompareInput, ctx: ToolContext): Promise<ResolvedCompare> {
  const outputDir = requireOutputDir(ctx)
  const baselineDir = await requireReadableDir(resolve(ctx.cwd, args.baseline_dir), ctx)
  const currentDir = await requireReadableDir(resolve(ctx.cwd, args.current_dir), ctx)
  await checkOutputDir(outputDir, ctx)
  if (baselineDir === currentDir) {
    throw new ToolError("invalid_argument", "The two directories are the same directory.")
  }
  const saving = join(outputDir, COMPARISONS_FOLDER)
  await refuseSavingFolder(saving, baselineDir, "baseline")
  await refuseSavingFolder(saving, currentDir, "current")
  const baselineNames = await screenshotNames(baselineDir, "baseline")
  const currentNames = await screenshotNames(currentDir, "current")
  const threshold = thresholdOf(args.threshold, ctx.options)
  return { outputDir, baselineDir, currentDir, baselineNames, currentNames, threshold }
}

/** The gate of `webui_screenshot_compare`: refuses what {@link resolveCompare} refuses, and returns otherwise. */
export async function gateCompare(args: ScreenshotCompareInput, ctx: ToolContext): Promise<void> {
  await resolveCompare(args, ctx)
}
