/** How `check-page.mjs` calls the built command line, and how it reads the report that comes back. */
import { execFile } from "node:child_process"
import { join } from "node:path"
import { IGNORED } from "./check-page-fixtures.mjs"
import { ROOT, notRun } from "./check-shared.mjs"

/** The built command line a call runs. */
export const CLI = join(ROOT, "dist", "cli.js")
/** The tool a call runs. */
const TOOL = "webui_page_read"
/** The viewport of a call that names no other. */
export const DESKTOP = "1280x800"
/** The size of a phone's screen, which is a touch viewport once it is written with `-touch`. */
export const PHONE = "375x812"
/** The touch viewport. */
export const TOUCH = `${PHONE}-touch`
/** Half the page's time of 30 seconds: a call that waited out a page, or the library's own 30 seconds, took all of it. */
export const LONG_BEFORE_MS = 15_000
/** The checks a page that ran them all lists, in the order of a report. */
const CHECKS = ["overflow", "accessibility", "focus", "errors", "requests", "images"]

/** Runs the built command line with the arguments and the text on standard input; gives its exit status with the JSON it printed. */
export function runCli(args, stdin = "") {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [CLI, ...args], (error, stdout, stderr) => {
      try {
        resolve({ status: error?.code ?? 0, json: JSON.parse(stdout) })
      } catch {
        reject(error ?? new Error(`The command did not give a JSON result: ${stderr}`))
      }
    })
    child.stdin.on("error", reject)
    child.stdin.end(stdin)
  })
}

/**
 * The call the Hermes plugin makes: `target` first, whose `pin` the `run` that follows is given, with the same
 * arguments on standard input and the same settings as flags. A call `target` refuses is never run.
 */
export async function callTool(tool, flags, input) {
  const args = [tool, "--cwd", ROOT, ...flags]
  const { json: target } = await runCli(["target", ...args], JSON.stringify(input))
  if (target.refused !== undefined) return { status: 0, refused: target.refused }
  if (typeof target.pin !== "string") throw new Error(`target gave no pin: ${JSON.stringify(target)}`)
  const { status, json } = await runCli(["run", ...args, `--pin=${target.pin}`], JSON.stringify(input))
  return { status, resources: target.resources, ...json }
}

/**
 * Calls the command line with one `check` call, the flags after its own and what else the call asks for, such as
 * `wait_for`; gives its exit status with the JSON it printed.
 */
export async function call(dir, pages, viewports, flags = [], more = {}) {
  const input = { method: "check", pages, viewports, color_schemes: ["light"], ignore_console: [IGNORED], ...more }
  const { status, json } = await runCli(
    ["run", TOOL, "--cwd", ROOT, "--state-dir", dir, ...flags],
    JSON.stringify(input),
  )
  return { status, ...json }
}

/**
 * The report of the named pages of the server at `origin`, or the end of the run when the engine is not there; `more` is
 * what else the call asks for, such as `wait_for`.
 */
export async function reportOf(dir, origin, names, viewports, more = {}) {
  const pages = names.map((name) => ({ name, url: `${origin}/${name}` }))
  const callResult = await call(dir, pages, viewports, [], more)
  const { status, result, error } = callResult
  if (status !== 0 || result === undefined) throw new Error(`The command failed: ${JSON.stringify(error)}`)
  const engine = result.not_run.find(({ reason }) => reason === "engine_missing" || reason === "engine_mismatch")
  if (engine) notRun(`${engine.reason}; run: ${engine.action}`)
  return result
}

/** Whether a report lists every check as having run, and no other. */
export function ranAll(report) {
  return only(report.checks, CHECKS)
}

/** The findings of one page at one viewport. */
export function findingsOf(report, page, viewport = DESKTOP) {
  return report.findings.filter((finding) => finding.page === page && finding.viewport === viewport)
}

/** The rules of the findings, sorted. */
export function rulesOf(findings) {
  return findings.map(({ rule }) => rule).sort()
}

/** Whether a finding of the rule, that `matches` where it is given, is among the findings. */
export function has(findings, rule, matches = () => true) {
  return findings.some((finding) => finding.rule === rule && matches(finding))
}

/** Whether the list is exactly the expected values, in order. */
export function only(list, expected) {
  return list.length === expected.length && expected.every((value, index) => list[index] === value)
}
