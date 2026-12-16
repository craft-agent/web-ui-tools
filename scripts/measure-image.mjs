/**
 * Counts how often the image tool (`webui_image_read`) agrees with an independent reader. Three sets: the 175 files
 * of PngSuite, which the tool and the reader (Pillow, in `scripts/measure-image-pillow.py`) both decode and whose
 * measures are computed from the reader's pixels; a list of drawn images, each held three ways (the tool against
 * what was drawn, the reader against what was drawn, the tool against the reader); and images of text drawn by the
 * engine's browser, on which the tool's `text` method looks for ten strings that are there and ten that differ from
 * them by one character and are not. Markdown goes to standard output, progress to standard error. It passes and
 * fails nothing. It needs the build (`pnpm run build`), the corpus (`pnpm run measure:fetch`) for PngSuite, Python 3
 * with Pillow for PngSuite and the drawn images, and the engine (`engine install`) for the images of text. Flags:
 * `--state-dir <dir>`, `--corpus-dir <dir>`, `--python <program>` (default `python3`), `--part <part>[,<part>…]`
 * (`pngsuite`, `drawn`, `text`; default all), `--out <file>` to write every file and image with both values,
 * `--keep <dir>` to copy there the images a disagreement is settled from. Exit 0: counted. 1: broke, or a flag is
 * wrong. 2: not run, since something a part needs is missing; `--part` leaves a part out.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { CLI_FILE, EXIT_FAILED, notRun, stateDir } from "./check-shared.mjs"
import { CORPORA, FETCH_COMMAND, corporaRoot, corpusDir, isFetched } from "./measure-corpora.mjs"
import { ANSWER } from "./measure-image-compare.mjs"
import { DRAWN } from "./measure-image-drawn.mjs"
import { gridImages, findOf } from "./measure-image-grid.mjs"
import { PARTS, reportText } from "./measure-image-print.mjs"
import { decodeFiles, drawImages, readerVersions } from "./measure-image-reader.mjs"
import { drawnRecord, fileRecord } from "./measure-image-records.mjs"
import { openShooter } from "./measure-image-shots.mjs"
import { callImage } from "./measure-image-tool.mjs"
import { FOUND, textRecord } from "./measure-image-words.mjs"
import { broke, option, writeOut } from "./measure-shared.mjs"

/** The corpus of the files read by both the tool and the reader. */
const CORPUS = "pngsuite"
/** Where in the corpus the files are. */
const CORPUS_PATH = ["tests", "pngsuite"]
/** The program that runs the reader unless `--python` names another. */
const DEFAULT_PYTHON = "python3"
/** After how many images of text a line of progress is printed. */
const PROGRESS_EVERY = 25

const argv = process.argv.slice(2)
/** Tells how far the run is, on standard error, so that standard output holds the report alone. */
const progress = (text) => console.error(text)

const asked = option(argv, "--part")?.split(",")
const unknown = (asked ?? []).filter((part) => !PARTS.includes(part))
if (unknown.length > 0) {
  console.error(`unknown part: ${unknown.join(", ")}; the parts are ${PARTS.join(", ")}`)
  process.exit(EXIT_FAILED)
}
const parts = asked ? PARTS.filter((part) => asked.includes(part)) : PARTS
const python = option(argv, "--python") ?? DEFAULT_PYTHON
const keepDirectory = option(argv, "--keep")

/** The sentence that says the parts that cannot run can be left out, naming the parts that would stay. */
const leaveOut = (...cannot) => {
  const others = parts.filter((one) => !cannot.includes(one))
  return others.length > 0 ? `; or leave ${cannot.join(" and ")} out with --part ${others.join(",")}` : ""
}

if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
const state = stateDir(argv, process.env)
const engineDir = join(state, "engine")
let corpus
if (parts.includes(CORPUS)) {
  corpus = corpusDir(corporaRoot(argv, process.env), CORPUS)
  if (!isFetched(corpus, CORPORA[CORPUS]))
    notRun(`the corpus ${CORPUS} is not fetched; run: ${FETCH_COMMAND}${leaveOut(CORPUS)}`)
}
let versions = {}
if (parts.includes(CORPUS) || parts.includes("drawn")) {
  try {
    versions = readerVersions(python)
  } catch (error) {
    notRun(`${error.message}${leaveOut(...parts.filter((part) => part !== "text"))}`)
  }
}
if (parts.includes("text") && !existsSync(join(engineDir, "engine.json")))
  notRun(`the engine is not installed; run: web-ui-tools-cli engine install${leaveOut("text")}`)

/** Copies an image to the directory `--keep` names, when it was given. */
function keep(file) {
  if (keepDirectory === undefined) return
  mkdirSync(keepDirectory, { recursive: true })
  copyFileSync(file, join(keepDirectory, basename(file)))
}

/** Reads the raw bytes of a decoded file, or nothing for a file the reader refused. */
const rawOf = (record) => (record.error === undefined ? readFileSync(record.raw) : undefined)

/** Measures one file through the tool. */
const measure = (cwd, path) => callImage(cwd, state, { method: "measure", path })

/** The records of PngSuite: every `.png` of the corpus, decoded by the reader and measured by the tool. */
async function pngsuiteRecords(work) {
  const directory = realpathSync(join(corpus, ...CORPUS_PATH))
  const names = readdirSync(directory)
    .filter((name) => name.endsWith(".png"))
    .sort()
  const decoded = decodeFiles(
    python,
    join(work, "pngsuite"),
    names.map((name) => join(directory, name)),
  )
  const records = []
  for (const [at, name] of names.entries()) {
    const reader = decoded[at]
    records.push(fileRecord({ file: name, tool: await measure(directory, name), reader, raw: rawOf(reader) }))
    if ((at + 1) % PROGRESS_EVERY === 0) progress(`pngsuite ${at + 1} of ${names.length}`)
  }
  return records
}

/** The records of the drawn images: drawn by the reader, decoded by it and measured by the tool. */
async function drawnRecords(work) {
  const directory = join(work, "drawn")
  const drawn = drawImages(python, directory, DRAWN)
  const failed = drawn.filter((one) => one.error !== undefined)
  if (failed.length > 0) throw new Error(`the reader could not draw ${failed[0].name}: ${failed[0].error}`)
  const decoded = decodeFiles(
    python,
    join(work, "drawn-raw"),
    drawn.map((one) => one.file),
  )
  const records = []
  for (const [at, spec] of DRAWN.entries()) {
    const reader = decoded[at]
    const record = drawnRecord({ spec, tool: await measure(directory, `${spec.name}.png`), reader, raw: rawOf(reader) })
    if (Object.values(record.ways).some((answers) => answers?.some((one) => one.answer === ANSWER.differ)))
      keep(drawn[at].file)
    records.push(record)
  }
  progress(`drawn ${records.length} of ${DRAWN.length}`)
  return records
}

/** The records of the images of text: drawn by the browser one at a time and read by the tool. */
async function textRecords(work, shooter) {
  const directory = join(work, "text")
  mkdirSync(directory, { recursive: true })
  const images = gridImages()
  const records = []
  for (const [at, image] of images.entries()) {
    const file = join(directory, `${image.id}.png`)
    writeFileSync(file, await shooter.shoot(image))
    const reply = await callImage(directory, state, {
      method: "text",
      path: `${image.id}.png`,
      languages: [image.language],
      find: findOf(image),
    })
    const record = textRecord(image, reply)
    if (record.strings.some((one) => one.changed && one.answer === FOUND.found)) keep(file)
    records.push(record)
    if ((at + 1) % PROGRESS_EVERY === 0) progress(`text ${at + 1} of ${images.length}`)
  }
  return records
}

let failure
let shooter
let work
try {
  work = realpathSync(mkdtempSync(join(tmpdir(), "measure-image-")))
  if (parts.includes("text")) {
    shooter = await openShooter(engineDir)
    versions = { ...versions, browser: shooter.version }
  }
  const data = { parts, versions, corpus: parts.includes(CORPUS) ? { [CORPUS]: CORPORA[CORPUS].revision } : {} }
  if (parts.includes(CORPUS)) data.pngsuite = await pngsuiteRecords(work)
  if (parts.includes("drawn")) data.drawn = await drawnRecords(work)
  if (parts.includes("text")) data.text = await textRecords(work, shooter)
  console.log(reportText(data))
  const file = writeOut(argv, { measurement: "image", ...data })
  if (file) progress(`wrote ${file}`)
} catch (error) {
  failure = error
} finally {
  await shooter?.close()
  if (work) rmSync(work, { recursive: true, force: true })
}
if (failure?.notRun) notRun(failure.message)
else if (failure) broke(failure)
