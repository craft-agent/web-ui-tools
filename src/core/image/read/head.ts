import { ToolError } from "../../errors"
import { REPORT_VERSION } from "../../page/limits"
import { decodePng, type PngImage } from "../../png/decode"
import { PngError } from "../../png/error"
import type { PngHeader } from "../../png/header"
import { MAX_IMAGE_PIXELS } from "../../png/limit"
import { unreadableImage, type ImageFile } from "../file"
import type { ImageReadOutput, Stored, StoredColor } from "../schemas"

/** The pixels of a megapixel, which the message of the pixel limit counts in. */
const PIXELS_PER_MEGAPIXEL = 1_000_000

/** The keys of a result that every image gives: its version, its path, its type and its size. */
export type ImageHead = Pick<ImageReadOutput, "report_version" | "path" | "type" | "width" | "height" | "images">

/** The name a result gives each color type of a PNG's header. */
const COLOR_NAMES: Readonly<Record<PngHeader["colorType"], StoredColor>> = {
  0: "grey",
  2: "rgb",
  3: "palette",
  4: "grey_alpha",
  6: "rgba",
}

/** How the header says a PNG stores its samples. */
export function storedOf(header: PngHeader): Stored {
  return { bit_depth: header.bitDepth, color: COLOR_NAMES[header.colorType], interlaced: header.interlaced }
}

/** The refusal of a PNG the reader cannot read, whose message holds neither the path nor any bytes. */
function refusalOf(error: PngError): ToolError {
  if (error.fault === "too_large") {
    return new ToolError(
      "invalid_argument",
      `The image is over the limit of ${MAX_IMAGE_PIXELS / PIXELS_PER_MEGAPIXEL} megapixels for an image whose pixels are read.`,
      { details: { limit_pixels: MAX_IMAGE_PIXELS } },
    )
  }
  return unreadableImage(error.message)
}

/** The pixels of a PNG, or the refusal of one that cannot be read. */
export function decodeOrRefuse(bytes: Uint8Array): PngImage {
  try {
    return decodePng(bytes)
  } catch (error) {
    if (error instanceof PngError) throw refusalOf(error)
    throw error
  }
}

/** The head of the result for an image file: its version, its real path, its type and its size, and for an ICO how many images it holds. */
export function headOf({ path, kind }: ImageFile): ImageHead {
  return {
    report_version: REPORT_VERSION,
    path,
    type: kind.type,
    width: kind.width,
    height: kind.height,
    ...(kind.images === undefined ? {} : { images: kind.images }),
  }
}
