import { execFile } from "node:child_process"
import { ROOT } from "./check-shared.mjs"
import { firstLine, pool } from "./measure-shared.mjs"

/** The tool the pages are read through. */
const TOOL = "webui_page_read"
/** How many findings and `not_run` entries one call asks for at most. */
const LIMIT = 200
/** The most output a call may print, in bytes. */
const MAX_BUFFER = 16 * 1024 * 1024
/** How long a call may take, in milliseconds. */
const CALL_MS = 10 * 60 * 1000
/** The reasons that say the engine is not there, which end the whole measurement. */
const ENGINE_REASONS = new Set(["engine_missing", "engine_mismatch"])
/** How many pages one call holds at most. */
const BATCH_SIZE = 10
/** How many calls run at once. */
const CALL_JOBS = 4

/**
 * One call of the built command line for the pages at the `viewports` and in the `schemes`:
 * `{ status, result? , error? }`; a non-zero status does not reject.
 */
export function callCheck(cli, stateDir, pages, { viewports, schemes }) {
  const args = [cli, "run", TOOL, "--cwd", ROOT, "--state-dir", stateDir]
  const input = { method: "check", pages, viewports, color_schemes: schemes, limit: LIMIT }
  return new Promise((done) => {
    const child = execFile(
      process.execPath,
      args,
      { maxBuffer: MAX_BUFFER, timeout: CALL_MS },
      (failure, stdout, stderr) => {
        const status = typeof failure?.code === "number" ? failure.code : failure ? 1 : 0
        try {
          const { result, error } = JSON.parse(stdout)
          if (result !== undefined || error !== undefined)
            return done({ status, ...(result !== undefined ? { result } : { error }) })
        } catch {}
        const message = firstLine(String(stderr).trim() || failure?.message || "it printed nothing")
        done({ status, error: { code: "no_json", message } })
      },
    )
    child.stdin.end(JSON.stringify(input))
  })
}

/** The first entry of a result that says the engine is not there. */
export const engineEntry = (result) => (result?.not_run ?? []).find((entry) => ENGINE_REASONS.has(entry.reason))

/** What `call` gave for the pages, as the entry of each: `{ result }`, `{ result, cut: true }` or `{ failed }`. */
function entriesOf(reply, pages) {
  const entry = engineEntry(reply.result)
  if (entry) throw Object.assign(new Error(`${entry.reason}; run: ${entry.action}`), { notRun: true })
  if (reply.result === undefined) {
    const { code, message } = reply.error ?? { code: "no_reply", message: "no result" }
    return pages.map((page) => [page.name, { failed: `${code}: ${firstLine(message)}` }])
  }
  const cut = reply.result.cut !== undefined
  return pages.map((page) => [page.name, { result: reply.result, ...(cut && { cut: true }) }])
}

/**
 * Reads pages through `call(pages)`, `size` pages to a call and `jobs` calls at once, and gives a `Map` from each
 * page's name to its entry. A call that failed or whose result was cut is done again with one page to a call. The
 * `onBatch` callback is told how many pages are done. Ends with `notRun` set when the engine is not there.
 */
export async function checkPages(pages, call, { size = BATCH_SIZE, jobs = CALL_JOBS, onBatch } = {}) {
  const batches = []
  for (let at = 0; at < pages.length; at += size) batches.push(pages.slice(at, at + size))
  const entries = new Map()
  let done = 0
  await pool(batches, jobs, async (batch) => {
    const first = entriesOf(await call(batch), batch)
    const whole = first.every(([, entry]) => entry.result !== undefined && !entry.cut)
    const taken = whole ? first : []
    for (const page of whole ? [] : batch) taken.push(...entriesOf(await call([page]), [page]))
    for (const [name, entry] of taken) entries.set(name, entry)
    done += batch.length
    onBatch?.(done, pages.length)
  })
  return new Map(pages.map((page) => [page.name, entries.get(page.name)]))
}
