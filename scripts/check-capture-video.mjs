/**
 * What `check-capture.mjs` makes of a take with ffmpeg, the way the written procedure will: the parts as numbered
 * frames, each part encoded alike, the parts joined without encoding again, and what the file is read with. The
 * programs are found on PATH, never installed, and run without a shell.
 */
import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, delimiter, dirname, join, resolve } from "node:path"
import { promisify } from "node:util"
import { parseFramehash } from "./check-capture-ledger.mjs"
import { isExecutable } from "./check-shared.mjs"

/** The programs the encode needs, by the name each is looked for under. */
const PROGRAMS = ["ffmpeg", "ffprobe"]
/** How many frames the still part holds. */
const STILL_FRAMES = 15
/** The digits in the name of a frame's file. */
const FRAME_DIGITS = 5
/** The names of the frames of a part as ffmpeg reads them, in order from 0. */
const FRAME_FILES = `%0${FRAME_DIGITS}d.png`
/** The name of the list the concat demuxer reads, beside the files it names. */
const LIST_FILE = "parts.txt"
/** How long one run of a program may take. */
const RUN_LIMIT_MS = 300_000
/** The most a program may print, in bytes: the hashes of a file are a line for each of its frames. */
const MOST_OUTPUT = 64 * 1024 * 1024
/** Errors only, so that whatever a program says is one. */
const QUIET = ["-v", "error"]
/** A file an earlier run left under the same name is written over. */
const OVERWRITE = ["-y"]
/**
 * Color: the frames are RGB over the full range, and the file is BT.709 over the limited range with the color
 * sampled at half the size, which is what players expect of H.264. `scale` makes the conversion, which marks the
 * file with its range and its matrix, and `setparams` marks it with the primaries and the transfer it then has: a
 * PNG names neither, and the options `-color_primaries` and `-color_trc` leave both unknown in the file.
 */
const COLOR = [
  "-vf",
  "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709",
]
/** How a file encoded so is marked, as ffprobe names the four marks of a video stream. */
export const COLOR_MARKS = {
  color_range: "tv",
  color_space: "bt709",
  color_primaries: "bt709",
  color_transfer: "bt709",
}
/** Codec: H.264 at one fixed quantizer, so that every part is encoded with the same settings whatever it shows. */
const CODEC = ["-c:v", "libx264", "-preset", "veryfast", "-qp", "18"]
/** Every frame its own key frame, and none that looks ahead: a part then begins and ends on a frame that stands alone. */
const KEY_FRAMES = ["-bf", "0", "-g", "1", "-keyint_min", "1", "-sc_threshold", "0"]
/** One time base for every part, so that the times of the parts count in the same unit when they are joined. */
const TIME_BASE = ["-video_track_timescale", "15360"]
/** No audio stream at all. */
const NO_AUDIO = ["-an"]
/** The concat demuxer, which reads a list of files and gives them as one; the names of the list are taken as they are. */
const CONCAT = ["-f", "concat", "-safe", "0"]
/** The video is copied as it is encoded, not encoded again. */
const COPY = ["-c:v", "copy"]
/** The first video stream, each decoded frame as a line with its SHA-256, on standard output. */
const FRAME_HASHES = ["-map", "0:v:0", "-f", "framehash", "-hash", "sha256", "-"]
/** What ffprobe is asked of a file: its streams and its format as JSON, with the frames counted by reading them. */
const PROBE = ["-count_frames", "-show_streams", "-show_format", "-of", "json"]
/** Decodes a file and writes nothing. */
const TO_NOTHING = ["-f", "null", "-"]
/**
 * The arguments the commands of this module are run with, by what each group is for. The capture skill gives the
 * same words for making a file and reading it back, and a test holds the two to each other.
 */
export const ARGUMENTS = {
  color: COLOR,
  codec: CODEC,
  keyFrames: KEY_FRAMES,
  timeBase: TIME_BASE,
  noAudio: NO_AUDIO,
  concat: CONCAT,
  copy: COPY,
  frameHashes: FRAME_HASHES,
  probe: PROBE,
  toNothing: TO_NOTHING,
}

const execFileAsync = promisify(execFile)

/** The name of the file of a part's frame, by its number from 0. */
function frameFile(number) {
  return `${String(number).padStart(FRAME_DIGITS, "0")}.png`
}

/** The first line of a text that is not empty, or nothing. */
function firstLine(text) {
  return String(text ?? "")
    .split("\n")
    .find((line) => line.trim() !== "")
}

/**
 * Runs a program without a shell and gives what it wrote, `{ stdout, stderr }`. A run that fails rejects with the
 * program's name, its exit code and the first line of its standard error. A check that ends while the program runs
 * ends the program too.
 */
async function run(program, args) {
  const running = execFileAsync(program, args, { timeout: RUN_LIMIT_MS, maxBuffer: MOST_OUTPUT })
  const end = () => running.child.kill()
  process.once("exit", end)
  try {
    return await running
  } catch (error) {
    const ended = error.signal ? `was ended by ${error.signal}` : "could not be run"
    const how = typeof error.code === "number" ? `exited with ${error.code}` : ended
    throw new Error(`${basename(program)} ${how}: ${firstLine(error.stderr) ?? firstLine(error.message)}`)
  } finally {
    process.off("exit", end)
  }
}

/**
 * The programs the encode needs, `{ ffmpeg, ffprobe }`: the absolute path of each, the first file of its name that
 * can be executed in the directories of `PATH`, or nothing for one that is in none of them.
 */
export function findPrograms(env = process.env) {
  const directories = (env.PATH ?? "").split(delimiter).filter((directory) => directory !== "")
  const find = (name) => directories.map((directory) => resolve(directory, name)).find(isExecutable)
  return Object.fromEntries(PROGRAMS.map((name) => [name, find(name)]))
}

/**
 * Writes the two parts of a file under a directory, each as a directory of numbered PNG files: `still`, the first
 * frame of the take held for 15 frames, which is what a title or a hold is, and `body`, one file for each frame of
 * the take, `frames[picks[k]].bytes`. It gives the parts in the order they are joined, each
 * `{ name, directory, frames, picks }`: `frames` is how many files it holds, and `picks` the frame each file is.
 */
export async function writeParts(directory, frames, picks) {
  if (picks.length === 0) throw new Error("the take has no frame to make a part of")
  const parts = { still: Array.from({ length: STILL_FRAMES }, () => picks[0]), body: picks }
  const written = []
  for (const [name, held] of Object.entries(parts)) {
    const part = join(directory, name)
    await mkdir(part, { recursive: true })
    for (const [number, pick] of held.entries()) await writeFile(join(part, frameFile(number)), frames[pick].bytes)
    written.push({ name, directory: part, frames: held.length, picks: held })
  }
  return written
}

/** The SHA-256 of each numbered file of a part as it is on the disk, in order, in hex. */
export async function writtenHashes(part) {
  const hashes = []
  for (let number = 0; number < part.frames; number += 1)
    hashes.push(
      createHash("sha256")
        .update(await readFile(join(part.directory, frameFile(number))))
        .digest("hex"),
    )
  return hashes
}

/**
 * Encodes one part, a directory of numbered frames, at `rate` frames a second, as H.264 in which every frame is a
 * key frame, so that parts encoded alike join without encoding again.
 */
export async function encodePart(ffmpeg, part, rate, output) {
  const input = ["-framerate", String(rate), "-i", join(part.directory, FRAME_FILES)]
  const encoding = [...COLOR, ...CODEC, ...KEY_FRAMES, ...TIME_BASE, ...NO_AUDIO]
  await run(ffmpeg, [...QUIET, ...OVERWRITE, ...input, ...encoding, output])
}

/** Joins files that were encoded alike, in the order given, into one. The files are in one directory, and the list of them is written there. */
export async function joinParts(ffmpeg, files, output) {
  const list = join(dirname(files[0]), LIST_FILE)
  const lines = files.map((file) => `file '${basename(file).replaceAll("'", "'\\''")}'`)
  await writeFile(list, `${lines.join("\n")}\n`)
  await run(ffmpeg, [...QUIET, ...OVERWRITE, ...CONCAT, "-i", list, ...COPY, ...NO_AUDIO, output])
}

/** The hash of each frame a file decodes to, in order. */
export async function frameHashes(ffmpeg, file) {
  const { stdout } = await run(ffmpeg, [...QUIET, "-i", file, ...FRAME_HASHES])
  return parseFramehash(stdout)
}

/** What ffprobe tells of a file, parsed. */
export async function probe(ffprobe, file) {
  const { stdout } = await run(ffprobe, [...QUIET, ...PROBE, file])
  return JSON.parse(stdout)
}

/** Whether a file decodes from its first frame to its last with nothing said: `{ passed, detail }`. */
export async function decodesWhole(ffmpeg, file) {
  try {
    const said = firstLine((await run(ffmpeg, [...QUIET, "-i", file, ...TO_NOTHING])).stderr)
    return { passed: said === undefined, detail: said ?? "" }
  } catch (error) {
    return { passed: false, detail: error.message }
  }
}
