import type { Dir } from "node:fs"
import { opendir } from "node:fs/promises"
import { ToolError } from "../../errors"

/** The most names a comparison takes on each side. */
export const MAX_NAMES = 100

/** The ending that makes an entry's name a screenshot's, compared in any case. */
const EXTENSION = ".png"

/** Which of the two directories a name or a failure belongs to. */
export type Side = "baseline" | "current"

/** How the names of two directories pair. */
export interface Pairing {
  readonly both: readonly string[]
  readonly onlyBaseline: readonly string[]
  readonly onlyCurrent: readonly string[]
}

/** Whether an entry's name is one a comparison takes: it ends in `.png`, in any case, and does not start with a dot. */
function isScreenshotName(name: string): boolean {
  return !name.startsWith(".") && name.slice(-EXTENSION.length).toLowerCase() === EXTENSION
}

/** The refusal of a directory with more names than a comparison takes. */
function tooMany(side: Side): ToolError {
  return new ToolError(
    "invalid_argument",
    `The ${side} directory holds more than ${MAX_NAMES} names that end in ${EXTENSION}; a comparison takes at most ${MAX_NAMES} on each side.`,
    { details: { max: MAX_NAMES } },
  )
}

/** The error for a directory that could not be listed: `not_found` when it is not there, else `forbidden`. */
function unlisted(side: Side, cause: unknown): ToolError {
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined
  if (code === "ENOENT" || code === "ENOTDIR") {
    return new ToolError("not_found", `The ${side} directory does not exist.`, { cause })
  }
  return new ToolError("forbidden", `The ${side} directory could not be listed.`, { cause })
}

/**
 * The names a comparison takes from a directory: the entries directly in it whose names end in `.png`,
 * in any case, and do not start with a dot, sorted by code unit. Throws ToolError.
 */
export async function screenshotNames(dir: string, side: Side): Promise<string[]> {
  let handle: Dir
  try {
    handle = await opendir(dir)
  } catch (cause) {
    throw unlisted(side, cause)
  }
  const names: string[] = []
  try {
    for await (const entry of handle) {
      if (!isScreenshotName(entry.name)) continue
      names.push(entry.name)
      if (names.length > MAX_NAMES) throw tooMany(side)
    }
  } catch (error) {
    throw error instanceof ToolError ? error : unlisted(side, error)
  } finally {
    await handle.close().catch(() => undefined)
  }
  return names.sort()
}

/** Pairs names exactly, case included; each list keeps the sorted order. */
export function pairNames(baseline: readonly string[], current: readonly string[]): Pairing {
  const inBaseline = new Set(baseline)
  const inCurrent = new Set(current)
  return {
    both: baseline.filter((name) => inCurrent.has(name)),
    onlyBaseline: baseline.filter((name) => !inCurrent.has(name)),
    onlyCurrent: current.filter((name) => !inBaseline.has(name)),
  }
}
