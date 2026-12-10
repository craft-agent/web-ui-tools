/** The cells the stack of a filler holds before it grows. */
const INITIAL_STACK = 1024

/**
 * Fills the groups of touching cells of a grid, corners included. The stack holds one start for each run of
 * cells still to be filled, so its size follows the shape of a group and not its area.
 */
export class CellFiller {
  private readonly cells: Uint8Array
  private readonly cols: number
  private readonly rows: number
  private stack = new Int32Array(INITIAL_STACK)
  private size = 0

  /** A filler of `cells`, a grid of `cols` by `rows` from the top row, one byte for each cell. */
  constructor(cells: Uint8Array, cols: number, rows: number) {
    this.cells = cells
    this.cols = cols
    this.rows = rows
  }

  /**
   * Sets every cell that holds `from` and is connected to cell `seed` through such cells to `to`, calling `visit`
   * once with each. `from` and `to` differ, and `seed` holds `from`.
   */
  fill(seed: number, from: number, to: number, visit?: (cell: number) => void): void {
    const { cells, cols, rows } = this
    this.size = 0
    this.push(seed)
    while (this.size > 0) {
      const cell = this.stack[--this.size]!
      if (cells[cell] !== from) continue
      const y = Math.floor(cell / cols)
      const row = y * cols
      let left = cell - row
      let right = left
      while (left > 0 && cells[row + left - 1] === from) left--
      while (right < cols - 1 && cells[row + right + 1] === from) right++
      for (let x = left; x <= right; x++) {
        cells[row + x] = to
        visit?.(row + x)
      }
      const first = Math.max(0, left - 1)
      const last = Math.min(cols - 1, right + 1)
      if (y > 0) this.pushRuns((y - 1) * cols, first, last, from)
      if (y < rows - 1) this.pushRuns((y + 1) * cols, first, last, from)
    }
  }

  /** Pushes the first cell of each run of `from` cells between columns `first` and `last` of the row at `row`. */
  private pushRuns(row: number, first: number, last: number, from: number): void {
    let inRun = false
    for (let x = first; x <= last; x++) {
      const holds = this.cells[row + x] === from
      if (holds && !inRun) this.push(row + x)
      inRun = holds
    }
  }

  /** Pushes `cell`, growing the stack when it is full. */
  private push(cell: number): void {
    if (this.size === this.stack.length) {
      const grown = new Int32Array(this.stack.length * 2)
      grown.set(this.stack)
      this.stack = grown
    }
    this.stack[this.size++] = cell
  }
}
