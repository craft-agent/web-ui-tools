import { lstat, mkdir, realpath, rmdir } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"
import { ToolError } from "../errors"
import { isWithinPlanned } from "../paths"
import type { ToolContext } from "../tool"

/** The directories an output directory must stay out of, as the call's context names them. */
type KeptDirs = Pick<ToolContext, "stateDir" | "ownDir">

/** The mode of every directory this tool makes. */
const DIRECTORY_MODE = 0o700
/** The folder, inside the output directory, that holds the folders of the calls that save screenshots. */
export const SCREENSHOTS_FOLDER = "screenshots"
/** The folder, inside the output directory, that holds the folders of the calls that save comparisons. */
export const COMPARISONS_FOLDER = "comparisons"
/** The most folders one second may give: `<time>`, then `<time>-2` up to `<time>-99`. */
const MAX_FOLDER_NUMBER = 99

/** The time a call's folder and manifest are named after; only a test changes it. */
export const clock = { now: (): Date => new Date() }

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined
}

/** The output directory of the call: `internal_error` when the entry point gave none, or a relative one. */
export function requireOutputDir(ctx: Pick<ToolContext, "outputDir">): string {
  const { outputDir } = ctx
  if (outputDir === undefined || !isAbsolute(outputDir)) {
    throw new ToolError("internal_error", "Saving files requires an absolute output directory.")
  }
  return outputDir
}

/**
 * Refuses an output directory that is, lies inside or holds the state directory
 * or the install directory (`forbidden`, naming the setting and no path), judged
 * by real path: a directory that does not exist yet by the real path of its
 * nearest existing ancestor. One that cannot be judged is `internal_error`.
 */
export async function checkOutputDir(outputDir: string, kept: KeptDirs): Promise<void> {
  for (const dir of [kept.stateDir, kept.ownDir]) {
    if (dir === undefined) continue
    let clash: boolean
    try {
      clash = (await isWithinPlanned(outputDir, dir)) || (await isWithinPlanned(dir, outputDir))
    } catch (cause) {
      throw new ToolError("internal_error", "The output directory could not be checked.", { cause })
    }
    if (clash) {
      throw new ToolError(
        "forbidden",
        "The output_dir setting names a directory the tools keep their own files in, one inside it, or one that holds it; set it to another directory.",
        { details: { setting: "output_dir" } },
      )
    }
  }
}

function folderError(cause: unknown): ToolError {
  return new ToolError("internal_error", "The folder for this call could not be created.", { cause })
}

/** Makes `path` when it is missing and refuses it unless it is a directory, not a link, whose real path lies directly in `realDir`. */
async function requireKindFolder(path: string, realDir: string): Promise<void> {
  try {
    await mkdir(path, { mode: DIRECTORY_MODE })
  } catch (cause) {
    if (errorCode(cause) !== "EEXIST") throw folderError(cause)
  }
  let plain: boolean
  try {
    plain = (await lstat(path)).isDirectory() && dirname(await realpath(path)) === realDir
  } catch (cause) {
    throw folderError(cause)
  }
  if (!plain) {
    throw new ToolError(
      "forbidden",
      "The folder for this kind of file is not a plain directory directly inside the output_dir directory.",
    )
  }
}

/** The time as an ISO 8601 text in UTC to the second, as a manifest gives it. */
export function createdAt(time: Date): string {
  return time.toISOString().replace(/\.\d{3}Z$/, "Z")
}

/** The time as `YYYYMMDD-HHMMSS`, in UTC. */
function stampOf(time: Date): string {
  return time.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")
}

/** Makes the call's own folder in `parent` with a plain `mkdir`, so a name that is taken is never reused. */
async function makeCallFolder(parent: string, time: Date): Promise<string> {
  const stamp = stampOf(time)
  for (let number = 1; number <= MAX_FOLDER_NUMBER; number++) {
    const path = join(parent, number === 1 ? stamp : `${stamp}-${number}`)
    try {
      await mkdir(path, { mode: DIRECTORY_MODE })
      return path
    } catch (cause) {
      if (errorCode(cause) !== "EEXIST") throw folderError(cause)
    }
  }
  throw new ToolError("internal_error", "No name for this call's folder was free.")
}

/**
 * Makes the output directory (and its parents) when it is missing, checks it
 * again now that it exists, makes the folder of the call's kind in it
 * (`kind`, such as {@link SCREENSHOTS_FOLDER}), and makes the call's own
 * folder there, named after `time`. Returns the folder's path.
 */
export async function makeFolder(outputDir: string, kept: KeptDirs, time: Date, kind: string): Promise<string> {
  try {
    await mkdir(outputDir, { recursive: true, mode: DIRECTORY_MODE })
  } catch (cause) {
    throw new ToolError("internal_error", "The output directory could not be created.", { cause })
  }
  await checkOutputDir(outputDir, kept)
  let realDir: string
  try {
    realDir = await realpath(outputDir)
  } catch (cause) {
    throw folderError(cause)
  }
  const kindFolder = join(outputDir, kind)
  await requireKindFolder(kindFolder, realDir)
  return makeCallFolder(kindFolder, time)
}

/** Removes the folder this call made when nothing was left in it; a folder that is not empty stays. */
export async function removeIfEmpty(folder: string): Promise<void> {
  await rmdir(folder).catch(() => {})
}
