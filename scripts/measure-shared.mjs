import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"

/** The exit code when a measurement broke. */
export const EXIT_BROKE = 1
/** The flag that names the file a measurement writes its counts to. */
const OUT_FLAG = "--out"
/** The z value of a 95% interval. */
const Z = 1.959963984540054
/** How many percent make a whole. */
const PERCENT = 100
/** The spaces of one level of indentation in a written file. */
const INDENT = 2

/** The value that follows a flag on the command line, or nothing when the flag is absent or last. */
export function option(argv, flag) {
  const at = argv.indexOf(flag)
  return at === -1 ? undefined : argv[at + 1]
}

/** The 95% Wilson score interval of `part` successes out of `whole`, or nothing when `whole` is 0. */
export function interval(part, whole) {
  if (whole === 0) return undefined
  const p = part / whole
  const denominator = 1 + (Z * Z) / whole
  const centre = (p + (Z * Z) / (2 * whole)) / denominator
  const half = (Z * Math.sqrt((p * (1 - p)) / whole + (Z * Z) / (4 * whole * whole))) / denominator
  return {
    low: part === 0 ? 0 : Math.max(0, centre - half),
    high: part === whole ? 1 : Math.min(1, centre + half),
  }
}

/** A table cell for a share: the count, the whole, the share and the interval, each as a whole percent. */
export function share(part, whole) {
  const bounds = interval(part, whole)
  if (bounds === undefined) return `${part} of ${whole}`
  const percent = (fraction) => Math.round(fraction * PERCENT)
  return `${part} of ${whole} (${percent(part / whole)}%, ${percent(bounds.low)}% to ${percent(bounds.high)}%)`
}

/** How many items have each key, in the order the keys are first met. */
export function tally(items, keyOf) {
  const counts = new Map()
  for (const item of items) {
    const key = keyOf(item)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/** One cell of a table: text, with `|` escaped and a line break made a space. */
function cell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r\n|\r|\n/g, " ")
}

/** A GitHub-flavoured Markdown table as one string, without a final line break. */
export function table(headers, rows) {
  const line = (cells) => `| ${cells.map(cell).join(" | ")} |`
  return [line(headers), line(headers.map(() => "---")), ...rows.map(line)].join("\n")
}

/** Writes `data` as JSON to the file `--out` names and gives its absolute path; with no `--out`, writes nothing. */
export function writeOut(argv, data) {
  const given = option(argv, OUT_FLAG)
  if (given === undefined) return undefined
  const file = resolve(given)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(data, null, INDENT)}\n`)
  return file
}

/** The first line of a text. */
export function firstLine(text) {
  return String(text).split("\n")[0]
}

/** Tells that a measurement broke, by the first line of the error, and sets the exit code without exiting. */
export function broke(error) {
  console.error(`broke: ${firstLine(error?.message ?? error)}`)
  process.exitCode = EXIT_BROKE
}

/**
 * Runs `work(item, index)` for every item, at most `jobs` at once, and gives the results in the items' order. A
 * rejection rejects the whole, and no item is started after it.
 */
export async function pool(items, jobs, work) {
  const results = new Array(items.length)
  let next = 0
  let stopped = false
  const worker = async () => {
    while (!stopped && next < items.length) {
      const index = next++
      try {
        results[index] = await work(items[index], index)
      } catch (error) {
        stopped = true
        throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, worker))
  return results
}
