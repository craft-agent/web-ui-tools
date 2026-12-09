/** A Markdown heading that opens with `#` signs, outside fenced code: its level is the sign count. */
const ATX_HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/
/** A line that opens or closes a fenced code block. */
export const FENCE = /^\s*(```|~~~)/
/** What a heading's anchor drops: everything but letters, marks, digits, spaces, `-` and `_`. */
const DROPPED_FROM_ANCHOR = /[^\p{L}\p{M}\p{N} _-]/gu

/** The text of each ATX heading of a Markdown file, in order, leaving out those inside fenced code. */
export function headingsOf(markdown: string): string[] {
  let fenced = false
  const headings: string[] = []
  for (const line of markdown.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced
      continue
    }
    const found = fenced ? null : ATX_HEADING.exec(line)
    if (found) headings.push(found[1]!)
  }
  return headings
}

/** The anchors GitHub gives the headings: lower-cased, punctuation dropped, spaces as `-`, a repeat numbered `-1`, `-2`. */
export function anchorsOf(headings: string[]): string[] {
  const seen = new Map<string, number>()
  return headings.map((heading) => {
    const base = heading.toLowerCase().replaceAll("`", "").replace(DROPPED_FROM_ANCHOR, "").replaceAll(" ", "-")
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return count === 0 ? base : `${base}-${count}`
  })
}
