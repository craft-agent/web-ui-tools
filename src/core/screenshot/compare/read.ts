import { constants } from "node:fs"
import { open, type FileHandle } from "node:fs/promises"
import { join } from "node:path"
import { decodePng, type PngImage } from "../../png/decode"
import { PngError } from "../../png/error"

/** The most bytes of a file a comparison reads. */
export const MAX_IMAGE_BYTES = 33_554_432

/**
 * How a file is opened: for reading, never through a link, and without waiting on a pipe that has no writer,
 * so what is not a plain file is told apart by `fstat` instead of hanging the open.
 */
const OPEN_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

/** Why one side of a pair could not be read. */
export type ReadFailure = "not_a_file" | "unreadable" | "too_large" | "not_png" | "damaged"

/** One side of a pair: its pixels, or why there are none. */
export type ReadResult = { readonly image: PngImage } | { readonly failure: ReadFailure }

/** The bytes of an open plain file of at most MAX_IMAGE_BYTES, or why they cannot be read. */
async function readBytes(handle: FileHandle): Promise<Uint8Array | ReadFailure> {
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

/** Reads the PNG named `name` directly in `dir`, never through a link. Never throws for a bad file. */
export async function readScreenshot(dir: string, name: string): Promise<ReadResult> {
  let handle: FileHandle
  try {
    handle = await open(join(dir, name), OPEN_FLAGS)
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined
    return { failure: code === "ELOOP" ? "not_a_file" : "unreadable" }
  }
  try {
    const bytes = await readBytes(handle)
    if (typeof bytes === "string") return { failure: bytes }
    try {
      return { image: decodePng(bytes) }
    } catch (error) {
      if (error instanceof PngError) return { failure: error.fault }
      throw error
    }
  } finally {
    await handle.close().catch(() => undefined)
  }
}
