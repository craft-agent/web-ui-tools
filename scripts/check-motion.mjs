/**
 * Loads the demos of web animations under scripts/fixtures/motion in the pinned browser and holds every demo to
 * three things: its trigger sets a motion off, nothing travels under reduced motion, and its content shows with
 * scripts off. A load whose verdict fails is done again on a fresh page, three loads at most. It is no part of
 * `pnpm test`: it needs the engine a person installs (`engine install`), and no built file. Exit 0: every demo
 * holds. 1: one failed. 2: not run, since the engine or the fixtures are missing.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import http from "node:http"
import { createRequire } from "node:module"
import { basename, extname, join, relative, resolve, sep } from "node:path"
import { MODES, content, openMode, sample, sectionsOf } from "./check-motion-page.mjs"
import { SAME_FORM, faultOf, movesVerdict, parseMoves, readVerdict, reducedVerdict } from "./check-motion-states.mjs"
import { EXIT_FAILED, ROOT, check, failures, listen, notRun, stateDir } from "./check-shared.mjs"

/** The trigger under which an element follows the pointer, so that only what follows the release is held to stillness. */
const DRAG = "drag"
/** The extension of a fixture. */
const FIXTURE = ".html"
/** What the name of a file or a folder starts with when the default run leaves it out. */
const LEFT_OUT = "_"
/**
 * How many times a demo is loaded at most for one verdict. A load whose verdict fails is set aside and done again on
 * a fresh page: a slow machine now and then delivers no frame inside a short transition, and a demo whose motion is
 * not real fails every load. The verdict of the last load is the one told.
 */
const LOADS = 3
/** The content types of the files a fixture may ask its own server for. */
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
}

/** The value that follows a flag on the command line. */
function option(argv, flag) {
  const at = argv.indexOf(flag)
  return at === -1 ? undefined : argv[at + 1]
}

/** Whether the path is a file. */
function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true
}

/** The fixtures under a directory, in its folders too; a file or a folder whose name starts with `_` is left out. */
function fixturesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith(LEFT_OUT))
    .flatMap((entry) => {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) return fixturesUnder(path)
      return entry.name.endsWith(FIXTURE) ? [path] : []
    })
}

/**
 * The fixtures of a run, sorted by path: every one under the directory, or with `only` those of one group, which
 * is a folder of the directory, a file directly in it named without its extension, or both.
 */
function fixturesOf(directory, only) {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return []
  if (only === undefined) return fixturesUnder(directory).sort()
  if (basename(only) !== only) return []
  const folder = join(directory, only)
  const file = `${folder}${FIXTURE}`
  const inFolder = statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? fixturesUnder(folder) : []
  return [...(isFile(file) ? [file] : []), ...inFolder].sort()
}

/** The group of a fixture: its folder under the directory, or its own name for a file directly in the directory. */
function groupOf(directory, file) {
  const [first, ...rest] = relative(directory, file).split(sep)
  return rest.length === 0 ? basename(first, FIXTURE) : first
}

/** Serves the files of a directory, and nothing outside it. */
function serve(directory) {
  return http.createServer((request, response) => {
    let path
    try {
      path = join(directory, decodeURIComponent(new URL(request.url, "http://localhost").pathname))
    } catch {
      path = directory
    }
    if (!path.startsWith(directory + sep) || !isFile(path)) {
      response.statusCode = 404
      response.end("not here")
      return
    }
    response.setHeader("content-type", TYPES[extname(path)] ?? "application/octet-stream")
    response.end(readFileSync(path))
  })
}

/** A count with its noun, in the singular for one. */
function count(number, noun) {
  return `${number} ${noun}${number === 1 ? "" : "s"}`
}

/** How many loads were set aside and done again. */
let aside = 0

/**
 * Prints the line of one verdict, with what the verdict notes of a demo that passed; a trigger that could not be
 * performed, or a load that failed, fails it. `judge` loads the demo afresh each time it is called: a load whose
 * verdict fails is done again, `LOADS` loads at most, after a line that says why it was set aside.
 */
async function verdict(what, judge) {
  let result
  for (let load = 1; load <= LOADS; load += 1) {
    try {
      result = await judge()
    } catch (error) {
      result = { passed: false, detail: error.message.split("\n")[0] }
    }
    if (result.passed || load === LOADS) break
    aside += 1
    console.log(`aside  load ${load}, ${what}: ${result.detail}`)
  }
  const { passed, detail, note } = result
  check(passed && note ? `${what} (${note})` : what, passed, detail)
}

/**
 * Prints the lines of one file: three verdicts for each demo, a line for each section that breaks the protocol and
 * one for each mode whose loads raised an error. `names` holds, by group, the file each name was first met in.
 */
async function checkFile(browser, origin, directory, file, names) {
  const path = relative(directory, file).split(sep).join("/")
  const group = groupOf(directory, file)
  const url = `${origin}/${path.split("/").map(encodeURIComponent).join("/")}`
  const sessions = {}
  let demos = 0
  try {
    for (const mode of Object.keys(MODES)) sessions[mode] = await openMode(browser, origin, mode)
    const sections = await sectionsOf(sessions.plain, url)
    if (sections.length === 0) check(`${group}: ${path} holds a demo`, false, "no element in it is marked data-entry")
    const taken = names.get(group) ?? names.set(group, new Map()).get(group)
    for (const section of sections) {
      demos += 1
      const label = `${group}: ${section.name.trim() || "(unnamed)"}`
      const first = taken.get(section.name)
      const fault = first === undefined ? faultOf(section) : `a section of ${first} has its name already`
      if (first === undefined) taken.set(section.name, path)
      if (fault !== undefined) {
        check(`${label} follows the protocol`, false, fault)
        continue
      }
      await verdict(`${label} moves on its trigger`, async () =>
        movesVerdict(await sample(sessions.motion, url, section), parseMoves(section.moves)),
      )
      if (section.reduced === SAME_FORM)
        check(`${label} keeps its form under reduced motion (not held to stillness)`, true)
      else
        await verdict(`${label} travels nowhere under reduced motion`, async () =>
          reducedVerdict(await sample(sessions.reduced, url, section, section.trigger === DRAG)),
        )
      await verdict(`${label} shows its content with scripts off`, async () =>
        readVerdict(await content(sessions.plain, url, section)),
      )
    }
  } catch (error) {
    check(`${group}: ${path} could be checked`, false, error.message.split("\n")[0])
  } finally {
    for (const session of Object.values(sessions)) await session.context.close()
  }
  for (const [mode, { errors }] of Object.entries(sessions))
    if (errors.size > 0) check(`${group}: ${path} raises no error ${MODES[mode].words}`, false, [...errors].join(" | "))
  return { group, demos }
}

const argv = process.argv.slice(2)
const engineDir = join(stateDir(argv, process.env), "engine")
if (!existsSync(join(engineDir, "engine.json")))
  notRun("the engine is not installed; run: web-ui-tools-cli engine install")
const directory = resolve(option(argv, "--fixtures") ?? join(ROOT, "scripts", "fixtures", "motion"))
const only = option(argv, "--only")
const files = fixturesOf(directory, only)
if (files.length === 0) notRun(`no fixture ${only === undefined ? "" : `of the group ${only} `}is under ${directory}`)

process.env.PLAYWRIGHT_BROWSERS_PATH = join(engineDir, "browsers")
const { chromium } = createRequire(join(engineDir, "package.json"))("playwright-core")
const browser = await chromium.launch({ headless: true, chromiumSandbox: true }).catch((error) => {
  notRun(`the engine's browser did not start: ${error.message.split("\n")[0]}`)
})

const server = serve(directory)
const groups = new Set()
let demos = 0
try {
  const origin = `http://127.0.0.1:${await listen(server)}`
  const names = new Map()
  for (const file of files) {
    const checked = await checkFile(browser, origin, directory, file, names)
    groups.add(checked.group)
    demos += checked.demos
  }
} catch (error) {
  check("the demos could be checked", false, error.message.split("\n")[0])
} finally {
  await browser.close()
  server.close()
}

const checked = `${count(demos, "demo")} in ${count(files.length, "file")} of ${count(groups.size, "group")}`
const again = aside === 0 ? "" : ` ${count(aside, "load")} set aside and done again.`
if (failures.length > 0) {
  console.log(`${checked}: ${count(failures.length, "check")} failed.${again}`)
  process.exit(EXIT_FAILED)
}
console.log(`${checked}: every check passed.${again}`)
