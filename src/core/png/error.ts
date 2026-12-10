/** Why bytes could not be read as a PNG. */
export type PngFault = "not_png" | "damaged" | "too_large"

/** An error of the reader: `fault` says which kind, and the message names what is wrong. */
export class PngError extends Error {
  readonly fault: PngFault

  constructor(fault: PngFault, message: string) {
    super(message)
    this.name = "PngError"
    this.fault = fault
  }
}

/** The error for bytes that start as a PNG does but break its format. */
export function damaged(message: string): PngError {
  return new PngError("damaged", message)
}
