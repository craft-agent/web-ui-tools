import { constants } from "node:fs"
import { open, type FileHandle } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"
import { ToolError } from "../errors"
import { requireReadableDir, type ReadableContext } from "../readable"
import { ImageKindError, readImageKind, type ImageKind } from "./kind"

/** The most bytes of an image file a tool reads. */
export const MAX_IMAGE_BYTES = 33_554_432

/** The bytes of a mebibyte. */
const BYTES_PER_MIB = 1_048_576

/** The mebibytes the limit is, for the message that names it. */
const MAX_IMAGE_MIB = MAX_IMAGE_BYTES / BYTES_PER_MIB

/**
 * How a file is opened: for reading, never through a link, and without waiting on a pipe that has no writer,
 * so what is not a plain file is told apart by `fstat` instead of hanging the open.
 */
const OPEN_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

/** Why a named file gave no bytes. */
export type FileFailure = "missing" | "not_a_file" | "unreadable" | "too_large"

/** The bytes of an open plain file of at most MAX_IMAGE_BYTES, or why they cannot be read. */
async function readBytes(handle: FileHandle): Promise<Uint8Array | FileFailure> {
  try {
    const info = await handle.stat()
    if (!info.isFile()) return "not_a_file"
    if (info.size > MAX_IMAGE_BYTES) return "too_large"
    const bytes = new Uint8Array(info.size)
    let filled = 0
    while (filled < bytes.length) {
      const { bytesRead } = await handle.read(bytes, filled, bytes.length - filled, filled)
      if (bytesRead === 0) break
      filled += bytesRead
    }
    return bytes.subarray(0, filled)
  } catch {
    return "unreadable"
  }
}

/** The bytes of the plain file `name` directly in `dir`, read never through a link, or why there are none. Never throws for a bad file. */
export async function readPlainFile(dir: string, name: string): Promise<Uint8Array | FileFailure> {
  let handle: FileHandle
  try {
    handle = await open(join(dir, name), OPEN_FLAGS)
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined
    if (code === "ENOENT") return "missing"
    return code === "ELOOP" ? "not_a_file" : "unreadable"
  }
  try {
    return await readBytes(handle)
  } finally {
    await handle.close().catch(() => undefined)
  }
}

/** One image file a call may read. */
export interface ImageFile {
  /** Its real path. */
  readonly path: string
  readonly bytes: Uint8Array
  readonly kind: ImageKind
}

/** The refusal of a file that gave no bytes; its message holds neither the path nor the name. */
function failureOf(failure: FileFailure): ToolError {
  switch (failure) {
    case "missing":
      return new ToolError("not_found", "No file is at the path.")
    case "unreadable":
      return new ToolError("not_found", "The file could not be read.")
    case "not_a_file":
      return new ToolError(
        "invalid_argument",
        "The path is no plain file (it is a link, a directory or something else), and a file is never read through a link.",
      )
    case "too_large":
      return new ToolError("invalid_argument", `The file is over the limit of ${MAX_IMAGE_MIB} MiB for an image.`, {
        details: { limit_bytes: MAX_IMAGE_BYTES },
      })
  }
}

/** The refusal of a file that starts as an image does and cannot be read as one; `fault` is the reader's sentence on what is wrong. */
export function unreadableImage(fault: string): ToolError {
  return new ToolError("invalid_argument", `The file starts as an image does and cannot be read as one. ${fault}`)
}

/** The refusal of bytes that are no readable image; its message holds none of them. */
function kindFailureOf(error: ImageKindError): ToolError {
  if (error.fault === "not_image") {
    return new ToolError(
      "invalid_argument",
      "The file is no image of a type the tools tell: PNG, JPEG, GIF, WebP, BMP or ICO.",
    )
  }
  return unreadableImage(error.message)
}

/** Reads the image file at `path`, absolute or relative to the working directory, when a call may read it. */
export async function readImageFile(path: string, ctx: ReadableContext): Promise<ImageFile> {
  const absolute = resolve(ctx.cwd, path)
  const name = basename(absolute)
  if (name === "") throw new ToolError("invalid_argument", "The path names no file.")
  const directory = await requireReadableDir(dirname(absolute), ctx)
  const bytes = await readPlainFile(directory, name)
  if (typeof bytes === "string") throw failureOf(bytes)
  try {
    return { path: join(directory, name), bytes, kind: readImageKind(bytes) }
  } catch (error) {
    if (error instanceof ImageKindError) throw kindFailureOf(error)
    throw error
  }
}
