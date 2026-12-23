/**
 * A character an address is compared with in its escaped form: any but a letter, a digit, `-`, `.`, `_`, `~`, a
 * delimiter of a URL other than the apostrophe, or `%`, which starts an escape already written. The apostrophe is
 * escaped too, since the parser escapes it in a query and leaves it in a path.
 */
const ESCAPED_CHARACTER = /[^A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]/gu

/**
 * The address as the URL parser writes it, with every `ESCAPED_CHARACTER` percent-escaped; a text that is no URL is
 * given back as it is. What the parser writes is ASCII, so the escaping never fails.
 */
function spelledOut(address: string): string {
  let written: string
  try {
    written = new URL(address).href
  } catch {
    return address
  }
  // `encodeURIComponent` leaves an apostrophe as it is.
  return written.replace(ESCAPED_CHARACTER, (character) => (character === "'" ? "%27" : encodeURIComponent(character)))
}

/**
 * Whether two addresses are one, however each is spelled. The browser and the runtime's URL parser do not escape the
 * same characters (measured in the pinned Chromium: it writes `|` in a path as `%7C`, the parser leaves `|`), so a page
 * that stayed where it was asked for would look as if it had moved. Every other difference counts: a trailing slash, a
 * query, a fragment, the case of a path.
 */
export function sameAddress(one: string, other: string): boolean {
  return spelledOut(one) === spelledOut(other)
}
