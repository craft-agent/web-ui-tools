/**
 * Records the page under scripts/fixtures/capture in a real browser through the DevTools protocol, the way a person
 * who follows a written procedure would, and holds the recording to what a script can tell: every frame has the size
 * asked for, the frames keep their cadence while an input moves the page and come again soon after it, every input
 * by touch or by wheel ends on a position measured on the page, the page is afterwards as it was, and every request
 * of the page went to the check's own server. A take that fails one of these is set aside and recorded again, three
 * takes at most. Where ffmpeg and ffprobe are on PATH it then makes a file of the take, a still and the take encoded
 * alike and joined without encoding again, and holds the file to what those two tell of it; where one is not, that
 * part is told as not run, and the check still ends 0 when the rest passed. It is no part of `pnpm test`: it needs
 * the engine a person installs (`engine install`) and the built command line (`pnpm run build`), or another
 * Chromium named with `--browser`. `--no-sandbox` starts the browser without its
 * sandbox, `--fixtures` records the page of another directory, `--scale` sets the device pixels to a CSS pixel (3
 * when it names none), and `--keep` names a new directory to leave the frames and the files of the encode in, for a
 * person to look at. The cadence is the machine's as much as the browser's: a machine too slow for a size fails it
 * there, and a smaller scale shows what that machine holds. Exit 0: every check passed. 1: one failed. 2: not run,
 * since the build, the engine or a browser that starts is missing, `--scale` names no scale, or `--keep` names a
 * directory that holds something.
 */
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import http from "node:http"
import { tmpdir } from "node:os"
import { extname, join, resolve, sep } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { connect, startBrowser } from "./check-capture-browser.mjs"
import {
  cadenceVerdict,
  conformanceVerdict,
  count,
  gesturesVerdict,
  gridOf,
  identityVerdict,
  landingVerdict,
  milliseconds,
  periodOf,
  pngSize,
  rasterVerdict,
  requestsVerdict,
  resumeVerdict,
  timelineOf,
  unchangedVerdict,
  warmVerdict,
} from "./check-capture-ledger.mjs"
import { inspect, isOn, offsetOf, openPage, record, rewind, swipe, traverse, wheel } from "./check-capture-page.mjs"
import {
  COLOR_MARKS,
  decodesWhole,
  encodePart,
  findPrograms,
  frameHashes,
  joinParts,
  probe,
  writeParts,
  writtenHashes,
} from "./check-capture-video.mjs"
import {
  CLI_FILE,
  EXIT_FAILED,
  ROOT,
  check,
  engineStatus,
  failures,
  listen,
  notRun,
  stateDir,
} from "./check-shared.mjs"

/** The flag for a machine where the browser refuses to start with its sandbox, such as a container run as root. */
const NO_SANDBOX = "--no-sandbox"
/** The directory of the page the take records. */
const FIXTURES = join(ROOT, "scripts", "fixtures", "capture")
/** The file of that page in its directory. */
const PAGE = "index.html"
/** The content types of the files the page asks its server for. */
const TYPES = { ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml" }
/** The layout the page is recorded at, in CSS pixels. */
const LAYOUT = { width: 360, height: 640 }
/** The device pixels to a CSS pixel when `--scale` names none. */
const USUAL_SCALE = 3
/** The scales `--scale` may name: a whole number of device pixels to a CSS pixel. */
const SCALES = [1, 2, 3]
/** The device pixels to a CSS pixel, set when the browser starts: a frame is the layout times this. */
const SCALE = Number(option(process.argv.slice(2), "--scale") ?? USUAL_SCALE)
/** The size asked of a frame and of a screenshot, in device pixels. */
const WANTED = { width: LAYOUT.width * SCALE, height: LAYOUT.height * SCALE }
/** The size given to an image that is no PNG. */
const NO_SIZE = { width: 0, height: 0 }
/** The frames of the take in a second. */
const RATE = 30
/** How far the rate of the take may be from a whole share of the browser's own. */
const SHARE_TOLERANCE = 0.02
/** How long the take holds before its first input and after each, in milliseconds. */
const HOLD_MS = 1000
/**
 * How many times the take is recorded at most. A take that fails a verdict is set aside and recorded again, as the
 * capture skill has it: a frame a busy machine lost is no fault of the procedure, and a fault of the procedure
 * fails every take. The last take's verdicts are the check's.
 */
const TAKES = 3
/** The inputs of the take, in order: so many on each scroller, of each kind. */
const PLAN = [
  { scroller: "cards", kind: "touch", count: 3 },
  { scroller: "main", kind: "touch", count: 6 },
  { scroller: "main", kind: "wheel", count: 2 },
]
/** How an input of each kind is made. */
const PERFORM = { touch: swipe, wheel }
/** The scrollers the take moves, each with its axis, in the order they are gone through before it. */
const NEEDED = { cards: "x", main: "y" }
/** What the snap type of such a scroller must hold: an input then always ends on a position. */
const MANDATORY = "mandatory"
/** The fewest positions such a scroller must have: a first, a last and one between them. */
const FEWEST_POSITIONS = 3
/** What is noted when no image was left to load by going through the page: it is no failure of the take. */
const NOT_LAZY = "the fixture no longer shows lazy loading"
/**
 * The longest the frames may stay away after an input, in seconds. In the pinned build the capturer shows no change
 * elsewhere on the page for about a quarter of a second after a movement that lasted a second has ended: 16
 * intervals of the browser, 266.7 ms. A swipe of the whole view lasts about that long at this scale and is mostly
 * followed by the wait; a movement that is over sooner, such as a wheel event, is not. The bar of the fixture never
 * rests, so that wait shows here. A build that makes it longer than this limit fails the check, and what the
 * capture skill says of it is to be measured again.
 */
const RESUME_LIMIT = 0.3
/** What the page may ask its server with. */
const METHODS = ["GET"]
/** What the part that needs ffmpeg and ffprobe is called where it does not run. */
const ENCODE = "the encode, the join and the decoded frames"
/**
 * The check that makes the file of the take: it passes when ffmpeg encoded both parts and joined them. That the
 * join encoded nothing again is what the frames of the file against its parts' show.
 */
const MADE = "the take is encoded and its parts are joined"
/** The check that the files handed to ffmpeg are the frames of the ledger, in the order of the timeline. */
const WRITTEN = "the numbered frames are those the timeline names"
/** The checks that read the file, in order: its frames against its parts', what ffprobe tells of it, a decode of all of it. */
const READS = {
  identity: "the file decodes to the frames of its parts",
  conformance: "the file is what was asked for",
  whole: "the file decodes whole",
}
/** How the name of the directory the file is made in begins, under the system's temporary directory. */
const WORK_PREFIX = "check-capture-file-"
/** The name of the file of the take. */
const FILE = "take.mp4"

/** How many checks ran to a verdict, how many did not run, and how many takes were set aside. */
const counted = { checks: 0, skipped: 0, aside: 0 }
/** What the check is doing: an error fails a check of this name. */
let doing = "the browser answers"

/** The value that follows a flag on the command line. */
function option(argv, flag) {
  const at = argv.indexOf(flag)
  return at === -1 ? undefined : argv[at + 1]
}

/** Whether the path is a file. */
function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true
}

/** A number as its ordinal: 2nd, 3rd, 4th. */
function ordinal(number) {
  const teen = number % 100 >= 11 && number % 100 <= 13
  return `${number}${teen ? "th" : (["th", "st", "nd", "rd"][number % 10] ?? "th")}`
}

/** Prints the line of one check and counts it. */
function held(what, passed, detail) {
  counted.checks += 1
  check(what, passed, detail)
}

/** Prints the line of one verdict, with what the verdict notes when it passed. */
function verdict(what, { passed, detail, note }) {
  held(passed && note ? `${what} (${note})` : what, passed, detail)
}

/** Prints the line of a check that did not run, and counts it. */
function skipped(what, reason) {
  counted.skipped += 1
  console.log(`not run  ${what}: ${reason}`)
}

/** Prints the line of a verdict that failed in a take which is recorded again; it fails nothing. */
function setAside(number, what, detail) {
  console.log(`aside  take ${number}, ${what}: ${detail}`)
}

/** The browser of the engine in a state directory; without the build or the engine the check does not run. */
function engineBrowser(directory) {
  if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")
  const { browser } = engineStatus(directory)
  if (browser === undefined || !isFile(browser))
    notRun("the engine is not installed; run: web-ui-tools-cli engine install")
  return browser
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

/** Whether an inspection shows what the take needs: each scroller it moves, on its axis, snapping, with positions. */
function needsVerdict({ scrollers, images }) {
  const found = Object.entries(NEEDED).map(([name, axis]) => {
    const scroller = scrollers.find((one) => one.name === name && one.axis === axis)
    if (scroller === undefined) return { fault: `no element named ${name} scrolls on ${axis}` }
    const { snapType, positions } = scroller
    if (!snapType.includes(MANDATORY)) return { fault: `the scroll-snap-type of ${name} is ${snapType}, not mandatory` }
    if (positions.length < FEWEST_POSITIONS)
      return { fault: `${name} has ${count(positions.length, "position")}, fewer than ${FEWEST_POSITIONS}` }
    return { words: `${name} with ${count(positions.length, "position")}` }
  })
  const faults = found.filter(({ fault }) => fault !== undefined).map(({ fault }) => fault)
  if (faults.length > 0) return { passed: false, detail: faults.join("; ") }
  const note = `${found.map(({ words }) => words).join(", ")}, ${count(images.length, "image")}`
  return { passed: true, detail: "", note }
}

/**
 * Whether the rate of the take is a whole share of the browser's own. `step` is how many of the browser's frames go
 * to one of the take, as near as a whole number comes, whether it passed or not.
 */
function shareVerdict(period) {
  const step = Math.round(1 / (RATE * period))
  if (step >= 1 && Math.abs(step * period * RATE - 1) < SHARE_TOLERANCE)
    return { passed: true, detail: "", note: `${milliseconds(period)} ms a frame, every ${ordinal(step)} taken`, step }
  if (period === undefined) return { passed: false, detail: "the frames have no interval", step }
  const detail = `${milliseconds(period)} ms a frame is no whole share of ${milliseconds(1 / RATE)} ms`
  return { passed: false, detail, step }
}

/** The way of the next input on a scroller: it turns back on the last position, and forward again on the first. */
function wayFrom(offset, { positions }, last = "forward") {
  if (isOn(offset, positions.at(-1), SCALE)) return "backward"
  return isOn(offset, positions[0], SCALE) ? "forward" : last
}

/** Whether a directory to keep the files in is new or empty, so that nothing of an earlier run is written over or encoded. */
function isFree(directory) {
  try {
    return readdirSync(directory).length === 0
  } catch (error) {
    return error.code === "ENOENT"
  }
}

/** Prints the line of a verdict that a program is run for; a program that fails fails the check with what it said. */
async function judged(what, judge) {
  try {
    verdict(what, await judge())
  } catch (error) {
    held(what, false, error.message.split("\n")[0])
  }
}

/**
 * Makes the file of the take the way the written procedure will, and holds it to what ffmpeg and ffprobe tell of
 * it: a still and the take, `frames[picks[k]]` for each of its frames, are encoded alike and joined without encoding
 * again. Where one of the two programs is not on PATH, this part does not run. The file is made in a directory of
 * its own, which is removed again, or in `kept`, which is left for a person to look at.
 */
async function encode(frames, hashes, picks, kept) {
  const programs = findPrograms()
  const missing = Object.keys(programs).find((name) => programs[name] === undefined)
  if (missing !== undefined) return skipped(ENCODE, `${missing} is not on PATH`)
  const { ffmpeg, ffprobe } = programs
  const directory = kept ?? (await mkdtemp(join(tmpdir(), WORK_PREFIX)))
  const sweep = { recursive: true, force: true }
  // A check that is ended from outside leaves no directory of its own behind either.
  if (kept === undefined) process.on("exit", () => rmSync(directory, sweep))
  try {
    const file = join(directory, FILE)
    let parts
    let files
    try {
      parts = await writeParts(directory, frames, picks)
      files = parts.map((part) => `${part.directory}.mp4`)
      for (const [at, part] of parts.entries()) await encodePart(ffmpeg, part, RATE, files[at])
      await joinParts(ffmpeg, files, file)
    } catch (error) {
      held(MADE, false, error.message.split("\n")[0])
      for (const what of [WRITTEN, ...Object.values(READS)]) skipped(what, "the file was not made")
      return
    }
    const [still, body] = parts
    await judged(WRITTEN, async () => {
      const strayed = []
      for (const part of parts) {
        const written = await writtenHashes(part)
        const at = written.findIndex((hash, number) => hash !== hashes[part.picks[number]])
        if (at !== -1) strayed.push(`file ${at} of ${part.name} is not frame ${part.picks[at]} of the ledger`)
      }
      return { passed: strayed.length === 0, detail: strayed.join("; ") }
    })
    held(`${MADE} (still of ${count(still.frames, "frame")}, body of ${body.frames})`, true)
    await judged(READS.identity, async () => {
      const hashed = []
      for (const [at, { name }] of parts.entries()) hashed.push({ name, hashes: await frameHashes(ffmpeg, files[at]) })
      return identityVerdict(hashed, await frameHashes(ffmpeg, file))
    })
    const asked = { ...WANTED, rate: RATE, frames: still.frames + body.frames, audio: false, marks: COLOR_MARKS }
    await judged(READS.conformance, async () => conformanceVerdict(await probe(ffprobe, file), asked))
    await judged(READS.whole, () => decodesWhole(ffmpeg, file))
    if (kept !== undefined) console.log(`The file is ${file}`)
  } finally {
    if (kept === undefined) await rm(directory, sweep)
  }
}

/**
 * Records one take of the plan and judges it. It gives the frames as they came, their ledger, the browser's
 * interval and the share of it the take shows, and `verdicts`, each `[what, verdict]`, in the order they are told.
 */
async function recorded(page, scrollerOf, before, origin) {
  doing = "the take could be recorded"
  const inputs = []
  const ways = new Map()
  const { frames: received, stopped } = await record(page, async () => {
    await delay(HOLD_MS)
    for (const { scroller: name, kind, count: times } of PLAN)
      for (let made = 0; made < times; made += 1) {
        const scroller = scrollerOf(name)
        ways.set(name, wayFrom(await offsetOf(page, scroller), scroller, ways.get(name)))
        inputs.push({ index: inputs.length, ...(await PERFORM[kind](page, scroller, ways.get(name))) })
        await delay(HOLD_MS)
      }
  })

  doing = "the page could be inspected after the take"
  const after = await inspect(page)
  const frames = received.map(({ index, time, bytes }) => {
    const hash = createHash("sha256").update(bytes).digest("hex")
    return { index, time, ...(pngSize(bytes) ?? NO_SIZE), hash }
  })

  doing = "the take could be judged"
  const period = periodOf(frames)
  const share = shareVerdict(period)
  // A frame is owed in every slot of the take while an input moves the page, which it is known to do until `moving`:
  // the capturer's wait begins a moment after the page has settled. A step that is no step fails the cadence there.
  const windows = inputs.map(({ index, started, moving }) => ({ name: `input ${index}`, from: started, to: moving }))
  const allowed = { origins: [origin], methods: METHODS }
  const verdicts = [
    ["every frame has the size asked for", rasterVerdict(frames, WANTED)],
    ["the rate of the take is a whole share of the browser's own", share],
    ["the frames keep the cadence", cadenceVerdict(frames, period, share.step, windows)],
    [
      `the frames come again within ${RESUME_LIMIT} s of an input`,
      resumeVerdict(frames, inputs, RESUME_LIMIT, stopped),
    ],
    ["every input ends on a measured position", landingVerdict(inputs, before.scrollers, SCALE)],
    ["the inputs are those of the plan", gesturesVerdict(inputs, PLAN)],
    ["the page is as it was", unchangedVerdict(before, after)],
    ["every request of the page went to the check's own server", requestsVerdict(page.requests, allowed)],
  ]
  return { received, frames, period, share, verdicts }
}

/**
 * Goes through the page, records the take, at most `TAKES` times, holds it to the verdicts and makes a file of it,
 * kept in `kept` if given. A take that fails a verdict is set aside and recorded again; the verdicts of the last
 * take are the ones told.
 */
async function take(client, page, before, origin, kept) {
  const scrollerOf = (name) => before.scrollers.find((one) => one.name === name && one.axis === NEEDED[name])
  const moved = Object.keys(NEEDED).map(scrollerOf)

  doing = "the page could be gone through"
  const cold = before.images.filter(({ complete, naturalWidth }) => !(complete && naturalWidth > 0)).length
  for (const scroller of moved) await traverse(page, scroller)
  const warm = warmVerdict((await inspect(page)).images)
  const lazy = cold === 0 ? `all of them before that: ${NOT_LAZY}` : `${cold} of them by going through the page`
  verdict("every image is loaded before the take", { ...warm, note: `${warm.note}, ${lazy}` })
  const away = []
  for (const scroller of moved) {
    const offset = await offsetOf(page, scroller)
    if (!isOn(offset, scroller.positions[0], SCALE)) away.push(`${scroller.name} is at ${offset}`)
  }
  held("both scrollers are back on their first position", away.length === 0, away.join("; "))

  doing = "a screenshot could be taken"
  const { data } = await client.send("Page.captureScreenshot", { format: "png" }, page.session)
  const shot = pngSize(Buffer.from(data, "base64")) ?? NO_SIZE
  const asked = shot.width === WANTED.width && shot.height === WANTED.height
  held("a screenshot has the size asked for", asked, `it is ${shot.width}x${shot.height}`)

  let made
  for (let number = 1; number <= TAKES; number += 1) {
    made = await recorded(page, scrollerOf, before, origin)
    const failed = made.verdicts.filter(([, { passed }]) => !passed)
    if (failed.length === 0 || number === TAKES) break
    counted.aside += 1
    for (const [what, { detail }] of failed) setAside(number, what, detail)
    // The next take starts where the first did. The outer scroller goes back first, which brings the inner into view.
    doing = "the page could be taken back to where a take starts"
    for (const scroller of moved.toReversed()) await rewind(page, scroller)
  }
  const { received, frames, period, share } = made
  for (const [what, one] of made.verdicts) verdict(what, one)

  doing = "the take could be encoded"
  if (!share.passed) return skipped(ENCODE, "the rate of the take is no whole share of the browser's own")
  // The file shows the grid the cadence was held on, whatever that verdict was: which frame a slot shows does not
  // depend on the windows, which only say where a frame was owed.
  const { picks } = timelineOf(gridOf(frames, period).slots, share.step, [])
  await encode(
    received,
    frames.map(({ hash }) => hash),
    picks,
    kept,
  )
}

const argv = process.argv.slice(2)
if (!SCALES.includes(SCALE)) notRun(`--scale takes one of ${SCALES.join(", ")}`)
const kept = option(argv, "--keep") === undefined ? undefined : resolve(option(argv, "--keep"))
if (kept !== undefined && !isFree(kept)) notRun(`--keep names a directory that holds something: ${kept}`)
const executable = option(argv, "--browser") ?? engineBrowser(stateDir(argv, process.env))
const size = [`--force-device-scale-factor=${SCALE}`, `--window-size=${LAYOUT.width},${LAYOUT.height}`]
const browser = await startBrowser(executable, [...size, ...(argv.includes(NO_SANDBOX) ? [NO_SANDBOX] : [])]).catch(
  (error) => notRun(`the browser did not start: ${error.message.split("\n")[0]}`),
)
const server = serve(resolve(option(argv, "--fixtures") ?? FIXTURES))
let client
try {
  client = await connect(browser.endpoint)
  browser.version = (await client.send("Browser.getVersion")).product
  console.log(`${browser.version}, started with ${browser.flags.join(" ")}`)

  doing = "the page could be opened"
  const origin = `http://127.0.0.1:${await listen(server)}`
  const page = await openPage(client, { url: `${origin}/${PAGE}`, ...LAYOUT })
  const before = await inspect(page)
  const needs = needsVerdict(before)
  verdict("the page has what the take needs", needs)
  if (needs.passed) await take(client, page, before, origin, kept)
} catch (error) {
  held(doing, false, error.message.split("\n")[0])
} finally {
  client?.close()
  await browser.stop()
  server.close()
}

if (failures.length > 0) {
  console.log(`${failures.length} of ${count(counted.checks, "check")} failed.`)
  process.exit(EXIT_FAILED)
}
const aside = counted.aside === 0 ? "" : ` ${count(counted.aside, "take")} set aside and recorded again.`
console.log(`${count(counted.checks, "check")} passed, ${counted.skipped} not run.${aside}`)
