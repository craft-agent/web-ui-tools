/**
 * The check of `webui_image_read` with the real OCR programs: it measures and reads the images of
 * `scripts/fixtures/image` through the built command line, with Tesseract and with a second program. It ends with
 * status 2 when Tesseract is not installed, after the lines that need no program.
 */
import { execFile, execFileSync } from "node:child_process"
import {
  accessSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, sep } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { CLI, only } from "./check-page-call.mjs"
import { EXIT_FAILED, ROOT, check, failures, notRun } from "./check-shared.mjs"

/** The tool a call runs. */
const TOOL = "webui_image_read"
/** The images of the check, which the check copies into a directory a call may read. */
const FIXTURES = join(ROOT, "scripts", "fixtures", "image")
/** A JPEG the unit tests read, which the check copies beside the images. */
const JPEG = join(ROOT, "src", "core", "image", "fixtures", "jpeg-magick-13x7.jpg")
/** The example of a second program, for Apple's Vision framework. */
const VISION_SOURCE = join(ROOT, "examples", "ocr-vision.swift")
/** The prefix of the directories a call makes for the images it hands to a program: `SCRATCH_PREFIX` in `src/core/image/read/text.ts`. */
const SCRATCH_PREFIX = "ocr-"
/** The time a call has before the check gives it up, which covers the first run of a newly built program. */
const CALL_TIME = 240_000
/** The time the build of the example has. */
const BUILD_TIME = 300_000
/** How much of a result a failed line prints. */
const EVIDENCE_LENGTH = 400
/** How many runs Tesseract makes on one image: two images in two page segmentation modes. */
const TESSERACT_READINGS = 4
/** How many runs a second program makes: one per image, the original and the foreground. */
const PROGRAM_READINGS = 2
/** What the second program prints, as one line of JSON. */
const SECOND_REPLY = {
  name: "check",
  lines: [{ text: "From the second program", confidence: 1, box: { x: 1, y: 2, width: 3, height: 4 } }],
}

/** The beginning of a value as text, for the evidence of a failed line. */
const show = (value) => JSON.stringify(value)?.slice(0, EVIDENCE_LENGTH)

/** The object with only the named keys. */
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object?.[key]]))

/** Runs the built command line on one call; gives the JSON it printed. */
function callImage(setup, input, { flags = [], env = process.env } = {}) {
  const args = [CLI, "run", TOOL, "--cwd", setup.work, "--state-dir", setup.state, ...flags]
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, args, { env, timeout: CALL_TIME }, (error, stdout, stderr) => {
      try {
        resolve(JSON.parse(stdout))
      } catch {
        reject(error ?? new Error(`The command did not give a JSON result: ${stderr}`))
      }
    })
    child.stdin.on("error", reject)
    child.stdin.end(JSON.stringify(input))
  })
}

/** The result of a call, or the error that came back in its place. */
const resultOf = (reply) => reply.result ?? reply.error

/** The numbers of `block.png`, which are known by hand, in the shape of `blockFacts`. */
const BLOCK_NUMBERS = {
  colors: [
    ["#0b1f3a", 16799],
    ["#ffffff", 3200],
    ["#ff0000", 1],
  ],
  counts: { pixels: 20000, colors: 3, foreground: 3201, regions: 2 },
  block: {
    pixels: 3200,
    box: { x: 60, y: 30, width: 80, height: 40 },
    margins: { left: 60, top: 30, right: 60, bottom: 30 },
    offset: { x: 0, y: 0 },
    color: "#ffffff",
    contrast: 16.5182,
  },
  mark: {
    pixels: 1,
    box: { x: 5, y: 7, width: 1, height: 1 },
    margins: { left: 5, top: 7, right: 194, bottom: 92 },
    offset: { x: -94.5, y: -42.5 },
    color: "#ff0000",
    contrast: 4.13113,
  },
  foreground: {
    box: { x: 5, y: 7, width: 135, height: 63 },
    offset: { x: -27.5, y: -11.5 },
  },
}

/** The fields of a result of `measure` that `BLOCK_NUMBERS` states. */
function blockFacts(result) {
  const [block, mark] = result.regions ?? []
  const part = ["pixels", "box", "margins", "offset"]
  return {
    colors: result.colors?.map(({ hex, pixels }) => [hex, pixels]),
    counts: result.counts,
    block: { ...pick(block, part), color: block?.color?.hex, contrast: block?.contrast },
    mark: { ...pick(mark, part), color: mark?.color?.hex, contrast: mark?.contrast },
    foreground: pick(result.foreground, ["box", "offset"]),
  }
}

/** Whether a result of `measure` holds the numbers of `block.png`. */
const holdsBlockNumbers = (result) => isDeepStrictEqual(blockFacts(result), BLOCK_NUMBERS)

/** Whether a result of `text` holds the string in a reading of the image. */
function foundIn(result, text, image) {
  const entry = result.find?.find((item) => item.text === text)
  return entry?.in?.some(({ reading }) => result.readings[reading]?.image === image) ?? false
}

/** The fields of a result of `text` that `foundIn` looks at: the strings looked for, and the image of each reading. */
const foundFacts = (result) => ({ find: result.find, images: result.readings?.map(({ image }) => image) })

/** Whether the list holds an entry with all of the properties. */
const holds = (list, properties) =>
  Array.isArray(list) &&
  list.some((entry) => Object.entries(properties).every(([key, value]) => entry?.[key] === value))

/** The path of the first executable named `tesseract` in the directories of the path, or undefined. */
function findTesseract() {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    const candidate = join(dir, "tesseract")
    try {
      accessSync(candidate, constants.X_OK)
      if (statSync(candidate).isFile()) return candidate
    } catch {
      // Not in this directory.
    }
  }
  return undefined
}

/** The first line of what a program prints on `--version`, which an older Tesseract prints on standard error. */
function versionOf(program) {
  try {
    const output = execFileSync(program, ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    return output.split("\n")[0]
  } catch (error) {
    return String(error.stderr ?? error.message).split("\n")[0]
  }
}

/** The directories of the system's temporary directory that a call made for its images. */
const scratchDirs = () => readdirSync(tmpdir()).filter((name) => name.startsWith(SCRATCH_PREFIX))

/** Writes the second program: it records what it was given in `record` and prints `SECOND_REPLY`. */
function writeSecondProgram(path, record) {
  const body = [
    `#!${process.execPath}`,
    'const { appendFileSync, readdirSync, realpathSync } = require("node:fs")',
    'const { dirname } = require("node:path")',
    "const image = process.argv[2]",
    "const dir = realpathSync(dirname(image))",
    `appendFileSync(${JSON.stringify(record)}, JSON.stringify({ image, cwd: realpathSync(process.cwd()), dir, files: readdirSync(dir) }) + "\\n")`,
    `console.log(${JSON.stringify(JSON.stringify(SECOND_REPLY))})`,
    "",
  ].join("\n")
  writeFileSync(path, body, { mode: 0o755 })
}

/** The checks that need no OCR program. */
async function checkMeasures(setup, noPath) {
  const block = resultOf(await callImage(setup, { path: "block.png", method: "measure" }))
  check(
    "the block image gives its colors, its two regions, their offsets and their ratios",
    holdsBlockNumbers(block),
    show(blockFacts(block)),
  )

  const card = resultOf(await callImage(setup, { path: "card.png", method: "measure" }))
  const [title, faint] = card.regions ?? []
  check(
    "the card's faint mark is a region of its own, in the lower right, with a ratio near 1",
    card.background?.hex === "#0b1f3a" &&
      card.regions?.length === 2 &&
      title.color.hex === "#ffffff" &&
      title.contrast === 16.5182 &&
      faint.box.x > 900 &&
      faint.box.y > 550 &&
      faint.color.hex === "#0f2542" &&
      faint.contrast >= 1 &&
      faint.contrast < 1.1,
    show({ background: card.background?.hex, regions: card.regions }),
  )

  const jpeg = resultOf(await callImage(setup, { path: "jpeg-magick-13x7.jpg", method: "measure" }))
  check(
    "a JPEG gives its type and its size, and its pixels as not_run (not_png), with no measure",
    jpeg.type === "jpeg" &&
      jpeg.width === 13 &&
      jpeg.height === 7 &&
      holds(jpeg.not_run, { measure: "pixels", reason: "not_png" }) &&
      jpeg.colors === undefined &&
      jpeg.regions === undefined,
    show(pick(jpeg, ["type", "width", "height", "not_run", "colors", "regions"])),
  )

  const fake = await callImage(setup, { path: "fake.png", method: "measure" })
  const present = await callImage(setup, { path: join(setup.outside, "present.png"), method: "measure" })
  const missing = await callImage(setup, { path: join(setup.outside, "missing.png"), method: "measure" })
  check(
    "a text file named .png is refused as invalid_argument, and a path outside the working directory as forbidden, with the same message whether or not a file is there",
    fake.error?.code === "invalid_argument" &&
      present.error?.code === "forbidden" &&
      missing.error?.code === "forbidden" &&
      present.error.message === missing.error.message,
    show([fake.error, present.error, missing.error]),
  )

  const env = { ...process.env, PATH: noPath }
  const bare = { work: setup.work, state: setup.bareState }
  const measured = resultOf(await callImage(bare, { path: "block.png", method: "measure" }, { env }))
  const read = resultOf(
    await callImage(bare, { path: "card.png", method: "text", find: ["dashboard", "oldbrand"] }, { env }),
  )
  check(
    "with a PATH that holds no program and a state directory that holds no engine, measure still gives the block's numbers, and text gives engine_missing with every string not looked for",
    holdsBlockNumbers(measured) &&
      holds(read.not_run, { engine: "tesseract", reason: "engine_missing" }) &&
      read.readings?.length === 0 &&
      read.find?.length === 2 &&
      read.find.every(({ found }) => found === null),
    show({ measured: blockFacts(measured), read: pick(read, ["not_run", "readings", "find"]) }),
  )
}

/** The checks of the readings of Tesseract. */
async function checkTesseract(setup, tesseract, noPath) {
  const card = resultOf(
    await callImage(setup, { path: "card.png", method: "text", find: ["dashboard", "oldbrand", "nothere"] }),
  )
  check(
    "the title is read from the original image, and the faint mark from the foreground image",
    foundIn(card, "dashboard", "original") && foundIn(card, "oldbrand", "foreground"),
    show(foundFacts(card)),
  )
  const missing = card.find?.find(({ text }) => text === "nothere")
  check(
    "a string that is not there is reported as not found in the four readings that ran",
    card.readings?.length === TESSERACT_READINGS && missing?.found === false && missing.searched === TESSERACT_READINGS,
    show({ readings: card.readings?.length, missing }),
  )

  const blank = resultOf(await callImage(setup, { path: "blank.png", method: "text" }))
  check(
    "a blank image gives four readings with no line, and nothing failed or did not run",
    blank.readings?.length === TESSERACT_READINGS &&
      blank.readings.every(({ lines }) => lines.length === 0) &&
      blank.failed?.length === 0 &&
      blank.not_run?.length === 0,
    show({
      readings: blank.readings?.map(({ lines }) => lines?.length),
      failed: blank.failed,
      not_run: blank.not_run,
    }),
  )

  const clear = resultOf(await callImage(setup, { path: "clear.png", method: "text", find: ["hello world 123"] }))
  check(
    "white text on a transparent background is read from the foreground image",
    foundIn(clear, "hello world 123", "foreground"),
    show(foundFacts(clear)),
  )

  const unknown = resultOf(await callImage(setup, { path: "card.png", method: "text", languages: ["zzz"] }))
  check(
    "a language with no data is not_run, naming it, and nothing is read",
    holds(unknown.not_run, { engine: "tesseract", reason: "language_missing", detail: "zzz" }) &&
      unknown.readings?.length === 0,
    show(pick(unknown, ["not_run", "readings"])),
  )

  const env = { ...process.env, PATH: noPath }
  const set = resultOf(
    await callImage(
      setup,
      { path: "card.png", method: "text", find: ["dashboard"] },
      { env, flags: ["--tesseract-path", tesseract] },
    ),
  )
  check(
    "with a PATH that holds no Tesseract, the tesseract_path setting brings the readings back",
    set.readings?.length === TESSERACT_READINGS && foundIn(set, "dashboard", "original"),
    show({ readings: set.readings?.length, ...foundFacts(set) }),
  )
}

/** The checks of a second program that follows the protocol, which the check writes itself. */
async function checkSecondProgram(setup, base) {
  const program = join(base, "second-program")
  const record = join(base, "second-program.jsonl")
  writeSecondProgram(program, record)
  const result = resultOf(
    await callImage(setup, { path: "card.png", method: "text" }, { flags: ["--ocr-program", program] }),
  )
  const own = (result.readings ?? []).slice(TESSERACT_READINGS)
  check(
    "a program the ocr_program setting names is run on both images, and its lines are readings of their own",
    result.readings?.length === TESSERACT_READINGS + PROGRAM_READINGS &&
      result.readings.slice(0, TESSERACT_READINGS).every(({ engine }) => engine === "tesseract") &&
      own.every(
        ({ engine, name, lines }) =>
          engine === "program" && name === "check" && lines[0]?.text === SECOND_REPLY.lines[0].text,
      ) &&
      only(own.map(({ image }) => image).sort(), ["foreground", "original"]),
    show({ readings: result.readings?.length, engines: result.readings?.map(({ engine }) => engine), own }),
  )

  const calls = existsSync(record)
    ? readFileSync(record, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : []
  const names = ["foreground.png", "original.png"]
  const dir = calls[0]?.dir
  const tmpRoot = realpathSync(tmpdir())
  check(
    "it was handed only files named original.png and foreground.png in one directory under the system's temporary directory, which is not the directory of the image and is gone when the call ends",
    calls.length === PROGRAM_READINGS &&
      only(calls.map(({ image }) => image.split(sep).pop()).sort(), names) &&
      calls.every((call) => call.dir === dir && call.cwd === dir && call.files.every((file) => names.includes(file))) &&
      dir.startsWith(tmpRoot + sep) &&
      dir !== realpathSync(setup.work) &&
      !existsSync(dir),
    show(calls),
  )
}

/** The line for the example of Apple's Vision framework, which builds and runs on macOS alone. */
async function checkVision(setup, base) {
  if (process.platform !== "darwin")
    return console.log("info   the example for Apple Vision was not built: this system is not macOS")
  try {
    execFileSync("swiftc", ["--version"], { stdio: "ignore" })
  } catch {
    return console.log("info   the example for Apple Vision was not built: swiftc is not on the PATH")
  }
  const program = join(base, "ocr-vision")
  let result
  let evidence = ""
  try {
    execFileSync("swiftc", ["-O", VISION_SOURCE, "-o", program], { stdio: "pipe", timeout: BUILD_TIME })
    result = resultOf(
      await callImage(setup, { path: "card.png", method: "text" }, { flags: ["--ocr-program", program] }),
    )
    evidence = show(result)
  } catch (error) {
    evidence = String(error.stderr ?? error.message).slice(0, EVIDENCE_LENGTH)
  }
  check(
    "the example for Apple Vision builds, and reads the card's title through the protocol",
    (result?.readings ?? []).some(
      ({ engine, name, lines }) =>
        engine === "program" && name === "apple-vision" && lines.some(({ text }) => /dashboard/i.test(text)),
    ),
    evidence,
  )
}

/** Runs the check. */
async function main() {
  const before = new Set(scratchDirs())
  const base = realpathSync(mkdtempSync(join(tmpdir(), "check-image-")))
  process.on("exit", () => rmSync(base, { recursive: true, force: true }))

  const work = join(base, "work")
  const outside = join(base, "outside")
  const noPath = join(base, "no-path")
  const setup = { work, state: join(work, "state"), bareState: join(work, "bare-state"), outside }
  for (const dir of [work, outside, noPath, setup.state, setup.bareState]) mkdirSync(dir, { recursive: true })
  for (const name of readdirSync(FIXTURES).filter((file) => file.endsWith(".png")))
    copyFileSync(join(FIXTURES, name), join(work, name))
  copyFileSync(JPEG, join(work, "jpeg-magick-13x7.jpg"))
  writeFileSync(join(work, "fake.png"), "this is a text file\n")
  writeFileSync(join(outside, "present.png"), "this is a text file\n")

  await checkMeasures(setup, noPath)

  const tesseract = findTesseract()
  if (tesseract === undefined) notRun("Tesseract is not installed; the lines above, which need no program, ran")
  console.log(`info   ${versionOf(tesseract)} at ${tesseract}`)

  await checkTesseract(setup, tesseract, noPath)
  await checkSecondProgram(setup, base)
  await checkVision(setup, base)

  rmSync(base, { recursive: true, force: true })
  const left = scratchDirs().filter((name) => !before.has(name))
  check("no directory of a call is left under the system's temporary directory", left.length === 0, left.join(", "))
  check("the check's own temporary directory is removed", !existsSync(base), base)
  if (failures.length > 0) process.exit(EXIT_FAILED)
}

await main()
