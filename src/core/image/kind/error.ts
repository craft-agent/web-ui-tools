/** Why bytes give no kind: they are no image of a type that is told, or start as one and cannot be read as it. */
export type ImageFault = "not_image" | "damaged"

/** An error of the kind reader: `fault` says which kind, and the message names what is wrong without quoting the bytes. */
export class ImageKindError extends Error {
  readonly fault: ImageFault

  constructor(fault: ImageFault, message: string) {
    super(message)
    this.name = "ImageKindError"
    this.fault = fault
  }
}

/** The error for bytes that start as an image of a told type does but break its format. */
export function damaged(message: string): ImageKindError {
  return new ImageKindError("damaged", message)
}

/** The error for bytes that are no image of a type that is told. */
export function notImage(): ImageKindError {
  return new ImageKindError("not_image", "The bytes are no image of a type the tools tell.")
}
