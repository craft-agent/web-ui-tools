import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listen } from "./check-shared.mjs"
import { callCheck, engineEntry } from "./measure-check.mjs"
import { callImage as callImageTool } from "./measure-image-tool.mjs"
import { TOUCH, VIEWPORTS } from "./measure-load.mjs"
import { serveFiles } from "./measure-serve.mjs"
import { firstLine } from "./measure-shared.mjs"
import { METHOD_MEASURE, METHOD_TEXT } from "./measure-skill-follow-calls.mjs"
import { HOST } from "./measure-skill-serve.mjs"

/** The color schemes the page of a task is read in. */
const SCHEMES = ["light", "dark"]
/** The color scheme the page a session left is read in. */
const LEFT_SCHEME = "light"
/** The name the one page of a call is given: the check takes names of lowercase letters, digits, `_` and `-`. */
const PAGE_NAME = "page"
/** The start of the name of the temporary directory a project is copied into. */
const TEMP_PREFIX = "skill-follow-plant-"
/** The check whose findings a session's page is counted by. */
const OVERFLOW_CHECK = "overflow"
/** The most regions an image's lines list. */
const MAX_REGION_LINES = 5
/** The tolerance the image is measured with: any difference counts. */
const TOLERANCE = 0
/** The text of a call that gave no error. */
const NO_REPLY = Object.freeze({ code: "no_reply", message: "no result" })

/** The line that says a call failed, from the `{ code, message }` of its error. */
function failedLine(error) {
  const { code, message } = error ?? NO_REPLY
  return `the call failed: ${code}: ${firstLine(message ?? "")}`
}

/** The names joined as a list: two with " and ", more with ", " and " and " before the last. */
function listOf(names) {
  if (names.length <= 2) return names.join(" and ")
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
}

/**
 * The lines that say what one reply of `callCheck` holds, for one page at the viewports, the two of `VIEWPORTS` by
 * default, in both schemes. The line that says nothing was found names the viewports: two joined by " and ", more by
 * ", " with " and " before the last.
 */
export function pageLines(reply, viewports = VIEWPORTS) {
  if (reply.result === undefined) return [failedLine(reply.error)]
  const { findings = [], not_run: notRun = [] } = reply.result
  const lines = [
    ...findings.map(
      (finding) =>
        `${finding.viewport}, ${finding.color_scheme}: ${finding.check} ${finding.rule} (${finding.severity})` +
        (finding.selector === undefined ? "" : ` ${finding.selector}`),
    ),
    ...notRun.map((entry) => {
      const where = [entry.viewport, entry.color_scheme].filter((part) => part !== undefined).join(", ")
      return `not run: ${entry.check} ${entry.reason}` + (where === "" ? "" : ` at ${where}`)
    }),
  ]
  if (lines.length > 0) return lines
  const schemes = SCHEMES.map((scheme) => `in ${scheme}`).join(" and ")
  return [`no finding at ${listOf(viewports)}, ${schemes}`]
}

/** The line of one region of a measure: the parts it has, after its number from 1. */
function regionLine(region, number) {
  const { box, offset, contrast } = region
  const parts = [
    box && `at ${box.x},${box.y}, ${box.width}x${box.height}`,
    offset && `offset ${offset.x} horizontally and ${offset.y} vertically`,
    typeof contrast === "number" && `contrast ${contrast}`,
  ].filter(Boolean)
  return `region ${number}: ${parts.join(", ")}`
}

/** The text that says which measure or reading an entry of `not_run` or `failed` is about, in parentheses. */
function namesOf(entry) {
  const names = entry.measure ?? [entry.engine, entry.image].filter(Boolean).join(" ")
  return names === "" ? "" : ` (${names})`
}

/** The line of a string of `find`. */
function foundLine(entry) {
  const verdict = entry.found === null ? "not read" : entry.found ? "found" : "not found"
  return `"${entry.text}": ${verdict}`
}

/**
 * The lines for the two replies of the image tool, each its result or `{ error: { code, message } }`; `text` is
 * `undefined` when no reading was asked for.
 */
export function imageLines(measure, text) {
  const lines = []
  if (measure.error !== undefined) lines.push(failedLine(measure.error))
  else {
    if (measure.background !== undefined)
      lines.push(`${measure.width}x${measure.height}, background ${measure.background.hex}`)
    if (measure.counts !== undefined) lines.push(`regions: ${measure.counts.regions}`)
    ;(measure.regions ?? []).slice(0, MAX_REGION_LINES).forEach((region, at) => lines.push(regionLine(region, at + 1)))
  }
  if (text?.error !== undefined) lines.push(failedLine(text.error))
  else lines.push(...(text?.find ?? []).map(foundLine))
  for (const reply of [measure, text]) {
    for (const entry of reply?.not_run ?? []) lines.push(`not run: ${entry.reason}${namesOf(entry)}`)
    for (const entry of reply?.failed ?? []) lines.push(`failed: ${entry.reason}${namesOf(entry)}`)
  }
  return lines
}

/** Closes a server and the connections it still holds, and resolves once it is closed. */
function close(server) {
  return new Promise((done) => {
    server.close(() => done())
    server.closeAllConnections()
  })
}

/** Serves `directory`, runs `use(origin)` and stops the server, also when `use` throws. */
export async function serving(directory, use) {
  const server = serveFiles(directory)
  try {
    return await use(`http://${HOST}:${await listen(server)}/`)
  } finally {
    await close(server)
  }
}

/** The result of an image call, or `{ error }` when it has none. */
const resultOf = (reply) => reply.result ?? { error: reply.error }

/**
 * What the tools give on the project of a task, outside any session: `{ task, engine, lines }`. `projects` is the
 * absolute path of the fixture's `projects` directory. A page task reads its page at the `plant.viewports` it names,
 * and at the two of `VIEWPORTS` when it names none. `callPage(pages, { viewports, schemes })` gives what
 * `callCheck` gives; `callImage(cwd, input)` gives `{ result }` or `{ error }`; by default both call the built
 * command line. A task with `engine: false` calls nothing. A project directory that does not exist throws.
 *
 * The directories of the task's project are copied, in order, into a temporary directory that the calls read from and
 * that is removed before the function returns, also when it throws; the fixture itself is never written to.
 */
export async function plantOf(
  task,
  {
    projects,
    cli,
    stateDir,
    callPage = (pages, options) => callCheck(cli, stateDir, pages, options),
    callImage = (cwd, input) => callImageTool(cwd, stateDir, input),
  },
) {
  const plant = { task: task.id, engine: task.engine, lines: [] }
  if (!task.engine) return plant
  const directory = mkdtempSync(join(tmpdir(), TEMP_PREFIX))
  try {
    for (const name of task.project) {
      const source = join(projects, name)
      if (!existsSync(source)) throw new Error(`the project directory ${source} does not exist`)
      cpSync(source, directory, { recursive: true })
    }
    if (task.plant.page !== undefined) {
      const { page, viewports = VIEWPORTS } = task.plant
      const reply = await serving(directory, (origin) =>
        callPage([{ name: PAGE_NAME, url: `${origin}${page}` }], { viewports, schemes: SCHEMES }),
      )
      plant.lines = pageLines(reply, viewports)
    } else {
      const { image, find } = task.plant
      const measure = resultOf(
        await callImage(directory, { method: METHOD_MEASURE, path: image, tolerance: TOLERANCE }),
      )
      const text = find && resultOf(await callImage(directory, { method: METHOD_TEXT, path: image, find }))
      plant.lines = imageLines(measure, text || undefined)
    }
    return plant
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

/**
 * What a session left on a page it was asked to change: `{ overflow }`, the number of findings of the overflow check
 * at the touch viewport in the light scheme, or `{ notRun }` with the reason when the call failed, the engine is
 * missing or the check did not run. The directory is served for the call only, and nothing in it is written or
 * removed; `callPage` is the same stand-in as in `plantOf`.
 */
export async function leftOf(
  directory,
  page,
  { cli, stateDir, callPage = (pages, options) => callCheck(cli, stateDir, pages, options) },
) {
  const reply = await serving(directory, (origin) =>
    callPage([{ name: PAGE_NAME, url: `${origin}${page}` }], { viewports: [TOUCH], schemes: [LEFT_SCHEME] }),
  )
  if (reply.result === undefined) {
    const { code, message } = reply.error ?? NO_REPLY
    return { notRun: `${code}: ${firstLine(message ?? "")}` }
  }
  const missing = engineEntry(reply.result)
  if (missing) return { notRun: missing.reason }
  const skipped = (reply.result.not_run ?? []).find((entry) => entry.check === OVERFLOW_CHECK)
  if (skipped) return { notRun: skipped.reason }
  return { overflow: (reply.result.findings ?? []).filter((finding) => finding.check === OVERFLOW_CHECK).length }
}
