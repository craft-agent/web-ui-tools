/** The significant digits a share or a ratio keeps. */
const SIGNIFICANT_DIGITS = 6

/** `value` kept to six significant digits. */
export function keepDigits(value: number): number {
  return Number(value.toPrecision(SIGNIFICANT_DIGITS))
}

/** The share of `part` in `whole`, kept to six significant digits. */
export function shareOf(part: number, whole: number): number {
  return keepDigits(part / whole)
}
