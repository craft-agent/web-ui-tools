import { execFile } from "node:child_process"
import { CLI_FILE } from "./check-shared.mjs"
import { firstLine } from "./measure-shared.mjs"

/** The tool the images are read through. */
const TOOL = "webui_image_read"
/** The most output a call may print, in bytes. */
const MAX_BUFFER = 16 * 1024 * 1024
/** How long a `measure` call may take, in milliseconds. */
const MEASURE_MS = 2 * 60 * 1000
/** How long a `text` call may take, in milliseconds: the tool's own limit is 300 seconds. */
const TEXT_MS = 6 * 60 * 1000
/** How long each method may take. */
const LIMITS = { measure: MEASURE_MS, text: TEXT_MS }

/**
 * One call of the built command line with the arguments of `input`, which names a method, for files under `cwd`:
 * `{ result }` or `{ error: { code, message } }`. A call that printed nothing readable is an error of code `no_json`.
 */
export function callImage(cwd, stateDir, input) {
  const args = [CLI_FILE, "run", TOOL, "--cwd", cwd, "--state-dir", stateDir]
  return new Promise((done) => {
    const child = execFile(
      process.execPath,
      args,
      { maxBuffer: MAX_BUFFER, timeout: LIMITS[input.method] },
      (failure, stdout, stderr) => {
        try {
          const { result, error } = JSON.parse(stdout)
          if (result !== undefined) return done({ result })
          if (error !== undefined) return done({ error })
        } catch {}
        const message = firstLine(String(stderr).trim() || failure?.message || "it printed nothing")
        done({ error: { code: "no_json", message } })
      },
    )
    child.stdin.end(JSON.stringify(input))
  })
}
