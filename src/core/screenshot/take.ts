import { Buffer } from "node:buffer"
import { lstat, open, realpath } from "node:fs/promises"
import { dirname, isAbsolute } from "node:path"
import type { DriverStepResult } from "../page/protocol"

/** The bytes every PNG file starts with. */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** The fixed sentence for a step that gave no screenshot; it carries no path and nothing a page gave. */
export const STEP_FAILED = "The browser could not take the screenshot."

/** The fixed sentence for a file the tool refused; it carries no path and nothing a page gave. */
export const FILE_REFUSED = "The file the driver named is not a plain PNG file in the call's scratch directory."

/** A screenshot the driver took, whose file the tool has checked. */
export type TakenShot = { path: string; width: number; height: number; cut: boolean }

/** A screenshot that can be saved, or the fixed sentence that says why not. */
export type Taken = { ok: true; shot: TakenShot } | { ok: false; detail: string }

/** Whether the file starts as a PNG does. */
async function startsAsPng(path: string): Promise<boolean> {
  const file = await open(path, "r")
  try {
    const head = Buffer.alloc(PNG_SIGNATURE.length)
    const { bytesRead } = await file.read(head, 0, head.length, 0)
    return bytesRead === head.length && head.equals(PNG_SIGNATURE)
  } finally {
    await file.close()
  }
}

/** Whether `path` is a regular file, not a link, whose real parent is the real directory `scratchDir`, and starts as a PNG does. */
async function isPlainPng(path: string, scratchDir: string): Promise<boolean> {
  if (!isAbsolute(path)) return false
  try {
    return (await lstat(path)).isFile() && dirname(await realpath(path)) === scratchDir && (await startsAsPng(path))
  } catch {
    return false
  }
}

/**
 * The screenshot a load's step gave, when it can be saved. The driver's word is
 * not taken for the path: the file must be a regular file, not a link, directly
 * in the call's scratch directory, and start as a PNG does.
 */
export async function takeShot(step: DriverStepResult | undefined, scratchDir: string): Promise<Taken> {
  if (step?.ok !== true || step.kind !== "screenshot") return { ok: false, detail: STEP_FAILED }
  const { path, width, height, cut } = step
  if (width < 1 || height < 1 || !(await isPlainPng(path, scratchDir))) return { ok: false, detail: FILE_REFUSED }
  return { ok: true, shot: { path, width, height, cut } }
}
