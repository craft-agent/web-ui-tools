import { isPng } from "../png/chunks"
import { PngError } from "../png/error"
import { readPngHeader } from "../png/header"
import { isBmp, readBmpSize } from "./kind/bmp"
import { damaged, notImage } from "./kind/error"
import { isGif, readGifSize } from "./kind/gif"
import { isIco, readIcoSize } from "./kind/ico"
import { isJpeg, readJpegSize } from "./kind/jpeg"
import { isWebp, readWebpSize } from "./kind/webp"

export { ImageKindError, type ImageFault } from "./kind/error"

/** The image types a tool tells by a file's bytes. */
export const IMAGE_TYPES = ["png", "jpeg", "gif", "webp", "bmp", "ico"] as const

/** One of the image types a tool tells. */
export type ImageType = (typeof IMAGE_TYPES)[number]

/** What a file's header says it is. */
export interface ImageKind {
  readonly type: ImageType
  readonly width: number
  readonly height: number
  /** For an ICO, how many images it holds; `width` and `height` are the largest one's. */
  readonly images?: number
}

/** The size a PNG's header states; a header the reader refuses is damaged. */
function pngKind(bytes: Uint8Array): ImageKind {
  try {
    const { width, height } = readPngHeader(bytes)
    return { type: "png", width, height }
  } catch (error) {
    if (error instanceof PngError) throw damaged(error.message)
    throw error
  }
}

/** The type and the size of an image, from its header alone. Throws ImageKindError. */
export function readImageKind(bytes: Uint8Array): ImageKind {
  if (isPng(bytes)) return pngKind(bytes)
  if (isJpeg(bytes)) return { type: "jpeg", ...readJpegSize(bytes) }
  if (isGif(bytes)) return { type: "gif", ...readGifSize(bytes) }
  if (isWebp(bytes)) return { type: "webp", ...readWebpSize(bytes) }
  if (isBmp(bytes)) return { type: "bmp", ...readBmpSize(bytes) }
  if (isIco(bytes)) return { type: "ico", ...readIcoSize(bytes) }
  throw notImage()
}
