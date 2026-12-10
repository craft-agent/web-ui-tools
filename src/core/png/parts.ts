import { joinBytes, type PngChunk } from "./chunks"
import { damaged } from "./error"

/** What the chunks of a file give besides its header. */
export interface PngParts {
  /** The data of the `PLTE` chunk, when the file has one before its image data. */
  readonly palette: Uint8Array | undefined
  /** The data of the first `tRNS` chunk before the image data, when the file has one. */
  readonly transparency: Uint8Array | undefined
  /** The data of every `IDAT` chunk, joined in order. */
  readonly imageData: Uint8Array
}

/** Whether the type names a chunk a reader may not skip: its first letter is upper case. */
function isCritical(type: string): boolean {
  return type.charCodeAt(0) < 0x61
}

/**
 * The palette, the transparency and the image data among the chunks after the header chunk, with the order and the
 * kinds of chunk checked. Throws PngError. Every other chunk that is not critical is ignored.
 */
export function splitChunks(chunks: readonly PngChunk[]): PngParts {
  let palette: Uint8Array | undefined
  let transparency: Uint8Array | undefined
  const pieces: Uint8Array[] = []
  for (const chunk of chunks.slice(1)) {
    if (chunk.type === "IDAT") {
      pieces.push(chunk.data)
    } else if (chunk.type === "PLTE") {
      if (pieces.length > 0) throw damaged("The PLTE chunk comes after the image data.")
      if (palette !== undefined) throw damaged("The file has two PLTE chunks.")
      palette = chunk.data
    } else if (chunk.type === "tRNS") {
      if (pieces.length === 0) transparency ??= chunk.data
    } else if (chunk.type === "IHDR") {
      throw damaged("The file has a second IHDR chunk.")
    } else if (chunk.type !== "IEND" && isCritical(chunk.type)) {
      throw damaged(`The file has a critical chunk, ${chunk.type}, that is not known.`)
    }
  }
  if (pieces.length === 0) throw damaged("The IDAT chunk is missing.")
  return { palette, transparency, imageData: joinBytes(pieces) }
}
