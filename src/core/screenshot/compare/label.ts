/** The columns of a glyph. */
const GLYPH_COLUMNS = 5

/** The rows of a glyph. */
const GLYPH_ROWS = 7

/** The pixels each cell of a glyph is drawn as, on a side. */
const SCALE = 2

/** The pixels from one letter's left edge to the next's: the glyph and one blank column, scaled. */
const PITCH = (GLYPH_COLUMNS + 1) * SCALE

/** The rows of pixels a label takes. */
export const LABEL_HEIGHT = GLYPH_ROWS * SCALE

/** The letters the labels use, each as its seven rows of five cells, `#` for ink. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".####"],
  b: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".###.", "#...#", "#....", "#...#", ".###."],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".####"],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#..#", ".#...", "###..", ".#...", ".#...", ".#..."],
  i: ["..#..", ".....", ".##..", "..#..", "..#..", "..#..", ".###."],
  l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  n: [".....", ".....", "####.", "#...#", "#...#", "#...#", "#...#"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: [".#...", ".#...", "####.", ".#...", ".#...", ".#..#", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#..##", ".##.#"],
}

/**
 * Paints row `y` (0 from the top, below LABEL_HEIGHT) of `text` into `row`, a row of 8-bit RGB pixels,
 * with its left edge at pixel `left`, in `color`. Ink beyond `width` pixels from `left` is left out.
 */
export function paintLabelRow(
  text: string,
  y: number,
  row: Uint8Array,
  left: number,
  width: number,
  color: readonly [number, number, number],
): void {
  const glyphRow = Math.floor(y / SCALE)
  const end = Math.min(text.length * PITCH, width)
  for (let x = 0; x < end; x++) {
    const column = Math.floor((x % PITCH) / SCALE)
    if (column >= GLYPH_COLUMNS) continue
    if (GLYPHS[text[Math.floor(x / PITCH)]!]![glyphRow]![column] !== "#") continue
    row.set(color, (left + x) * 3)
  }
}
