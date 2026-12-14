import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { firstLine } from "./measure-shared.mjs"

/** The reader: one Python file that decodes and draws with Pillow and decides nothing. */
const READER_FILE = fileURLToPath(new URL("measure-image-pillow.py", import.meta.url))
/** The flag that runs Python isolated: no script directory, no environment variable and no user site on its path. */
const ISOLATED = "-I"
/** The most output a run of the reader may print, in bytes. */
const MAX_BUFFER = 256 * 1024 * 1024
/** The error code of a program that cannot be started. */
const NOT_FOUND = "ENOENT"

/** Runs the reader with a command, its arguments and standard input; gives the run (`status`, `stdout`, `stderr`, `error`). */
function run(python, args, input) {
  return spawnSync(python, [ISOLATED, READER_FILE, ...args], { encoding: "utf8", input, maxBuffer: MAX_BUFFER })
}

/** The lines the reader printed, each parsed; throws when a run failed or printed what is not JSON. */
function linesOf(done, what) {
  if (done.error || done.status !== 0) {
    const said = firstLine(String(done.stderr ?? "").trim() || done.error?.message || `exit ${done.status}`)
    throw new Error(`the reader failed on ${what}: ${said}`)
  }
  return done.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line))
}

/**
 * The versions of Python and Pillow, `{ python, pillow }`. When the program cannot be started or cannot import
 * Pillow, throws an error with `notRun` set that says what to install.
 */
export function readerVersions(python) {
  const done = run(python, ["version"])
  if (done.error?.code === NOT_FOUND)
    throw Object.assign(
      new Error(`${python} is not on PATH; install Python 3 with Pillow, or give --python <program>`),
      {
        notRun: true,
      },
    )
  const printed = done.status === 0 ? String(done.stdout ?? "").trim() : ""
  let versions
  try {
    versions = JSON.parse(printed)
  } catch {}
  if (!versions?.python || !versions?.pillow) {
    const said = firstLine(String(done.stderr ?? "").trim() || done.error?.message || `exit ${done.status}`)
    throw Object.assign(
      new Error(
        `${python} cannot run the reader (${said}); install Pillow for it with: ${python} -m pip install Pillow`,
      ),
      { notRun: true },
    )
  }
  return versions
}

/** Decodes files into raw RGBA files under `outDir`: one record for each file, in order, with `raw` or `error`. */
export function decodeFiles(python, outDir, files) {
  return linesOf(run(python, ["decode", outDir, ...files]), "decode")
}

/** Draws the images of a list (see `DRAWN`) as PNG files under `outDir`: one record for each, with `file` or `error`. */
export function drawImages(python, outDir, images) {
  return linesOf(run(python, ["draw", outDir], JSON.stringify(images)), "draw")
}
