import { readPlainFile } from "../../image/file"
import { decodePng, type PngImage } from "../../png/decode"
import { PngError } from "../../png/error"

export { MAX_IMAGE_BYTES } from "../../image/file"

/** Why one side of a pair could not be read. */
export type ReadFailure = "not_a_file" | "unreadable" | "too_large" | "not_png" | "damaged"

/** One side of a pair: its pixels, or why there are none. */
export type ReadResult = { readonly image: PngImage } | { readonly failure: ReadFailure }

/** Reads the PNG named `name` directly in `dir`, never through a link. Never throws for a bad file. */
export async function readScreenshot(dir: string, name: string): Promise<ReadResult> {
  const bytes = await readPlainFile(dir, name)
  if (typeof bytes === "string") return { failure: bytes === "missing" ? "unreadable" : bytes }
  try {
    return { image: decodePng(bytes) }
  } catch (error) {
    if (error instanceof PngError) return { failure: error.fault }
    throw error
  }
}
