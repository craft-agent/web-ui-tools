import type { Stats } from "node:fs"
import { realpath, stat } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { ToolError } from "./errors"
import { isWithinPlanned } from "./paths"
import type { ToolContext } from "./tool"

/** The name of the setting that adds directories a call may read. */
export const IMAGE_DIRS_OPTION = "image_dirs"
/** The most directories the setting takes. */
export const MAX_IMAGE_DIRS = 20

/** The parts of the call's context that the rule reads. */
export type ReadableContext = Pick<ToolContext, "cwd" | "ownDir" | "stateDir" | "outputDir" | "options">

/** Builds the refusal of a directory outside the rule, which holds no path and does not say whether the directory exists. */
function outside(): ToolError {
  return new ToolError(
    "forbidden",
    "The directory is outside those a call may read: the working directory, the output directory and the directories the image_dirs setting adds. A person adds it to the setting to allow it.",
    { details: { setting: IMAGE_DIRS_OPTION } },
  )
}

/** Builds the refusal of a directory the tools keep their own files in, or one inside it. */
function kept(): ToolError {
  return new ToolError(
    "forbidden",
    "The directory is one the tools keep their own files in, or inside one. Name another directory.",
    { details: { setting: IMAGE_DIRS_OPTION } },
  )
}

/** The directories the `image_dirs` setting adds: its absolute entries when it is an array of strings, else none. */
function addedDirs(options: ToolContext["options"]): string[] {
  const value = options?.[IMAGE_DIRS_OPTION]
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === "string" && isAbsolute(entry))
}

/** Whether `dir` is `root` or inside it by real path; a root that cannot be resolved holds nothing. */
async function holds(root: string, dir: string): Promise<boolean> {
  try {
    return await isWithinPlanned(dir, root)
  } catch {
    return false
  }
}

/** Whether any of `roots` holds `dir`, asking each in turn and stopping at the first that does. */
async function heldByAny(roots: string[], dir: string): Promise<boolean> {
  for (const root of roots) {
    if (await holds(root, dir)) return true
  }
  return false
}

/**
 * Refuses a directory a call may not read, and gives the real path of one it may.
 * `dir` is absolute.
 */
export async function requireReadableDir(dir: string, ctx: ReadableContext): Promise<string> {
  if (!isAbsolute(dir)) {
    throw new ToolError("internal_error", "Reading a directory requires an absolute path.")
  }
  for (const own of [ctx.stateDir, ctx.ownDir]) {
    if (own === undefined) continue
    let inside: boolean
    try {
      inside = await isWithinPlanned(dir, own)
    } catch {
      throw outside()
    }
    if (inside) throw kept()
  }
  const roots = [ctx.cwd, ...(ctx.outputDir === undefined ? [] : [ctx.outputDir]), ...addedDirs(ctx.options)]
  if (!(await heldByAny(roots, dir))) throw outside()
  let info: Stats
  try {
    info = await stat(dir)
  } catch (cause) {
    const code = cause instanceof Error && "code" in cause ? cause.code : undefined
    if (code === "ENOENT" || code === "ENOTDIR") {
      throw new ToolError("not_found", "The directory does not exist.", { cause })
    }
    throw new ToolError("internal_error", "The directory could not be read.", { cause })
  }
  if (!info.isDirectory()) {
    throw new ToolError("invalid_argument", "The path is not a directory.")
  }
  return realpath(dir)
}
