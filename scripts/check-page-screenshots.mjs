/** The lines of `check-page.mjs` for `webui_screenshot_create`, called the way the Hermes plugin calls a tool that writes. */
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { MOVED_TO, NO_ANSWER, SHOWN_ADDRESS, TALL_HEIGHT, WENT_TO } from "./check-page-fixtures.mjs"
import { DESKTOP, LONG_BEFORE_MS, TOUCH, callTool, only, runCli } from "./check-page-call.mjs"
import { ROOT, check, notRun } from "./check-shared.mjs"

/** The tool a call runs. */
const TOOL = "webui_screenshot_create"
/** The read tool a read-only command line still lists. */
export const READ_TOOL = "webui_page_read"
/** How tall a screenshot is at most: a copy of `MAX_SCREENSHOT_HEIGHT` in `src/core/page/protocol.ts`, which a plain script cannot import. */
const MAX_HEIGHT = 16_384
/** Where a PNG's header gives its width and its height. */
const PNG_WIDTH_OFFSET = 16
const PNG_HEIGHT_OFFSET = 20
/** The folder a call that is refused must not leave in the state directory. */
const REFUSED_FOLDER = "screenshots-refused"

/** The permission bits of a file or folder. */
export const modeOf = (path) => statSync(path).mode & 0o777
/** The SHA-256 of a file's bytes, in hex. */
export const digestOf = (path) => createHash("sha256").update(readFileSync(path)).digest("hex")
/** The width in pixels that a PNG's header gives. */
export const widthOf = (path) => readFileSync(path).readUInt32BE(PNG_WIDTH_OFFSET)
/** The height in pixels that a PNG's header gives. */
export const heightOf = (path) => readFileSync(path).readUInt32BE(PNG_HEIGHT_OFFSET)
/** The manifest a result points to, read and parsed. */
const manifestOf = (result) => JSON.parse(readFileSync(result.manifest, "utf8"))
/** What a folder's files hold and when they were written, by path. */
const snapshotOf = (result) =>
  JSON.stringify(
    [...result.files.map(({ path }) => path), result.manifest].map((path) => [
      path,
      digestOf(path),
      statSync(path).mtimeMs,
    ]),
  )

/** The result of a call that saved, or the end of the run when the engine is not there. */
export async function shoot(flags, pages, viewports, colorSchemes) {
  const { status, result, error, refused } = await callTool(TOOL, flags, {
    pages,
    viewports,
    color_schemes: colorSchemes,
  })
  const failure = refused ?? error
  if (failure?.details?.action === "engine_install") notRun(failure.message)
  if (status !== 0 || result === undefined) throw new Error(`The command failed: ${JSON.stringify(failure)}`)
  return result
}

/** Prints the lines for the screenshot tool. */
export async function checkScreenshots(dir, origin) {
  const output = mkdtempSync(join(tmpdir(), "web-ui-shots-"))
  const emptyState = mkdtempSync(join(tmpdir(), "web-ui-no-engine-"))
  const flags = ["--state-dir", dir, "--output-dir", output]
  const refusedDir = join(dir, REFUSED_FOLDER)
  const pageOf = (name) => ({ name, url: `${origin}/${name}` })
  try {
    const first = await shoot(flags, [pageOf("scheme"), pageOf("clean")], [DESKTOP, TOUCH], ["light", "dark"])
    const expected = ["scheme", "clean"].flatMap((page) =>
      [DESKTOP, TOUCH].flatMap((viewport) => ["light", "dark"].map((scheme) => `${page}-${viewport}-${scheme}.png`)),
    )
    const manifest = manifestOf(first)
    const paths = first.files.map(({ path }) => path)
    const screenshots = join(output, "screenshots")
    check(
      "two pages at two viewports in both color schemes give eight PNG files in one new folder, each as wide as its viewport, and a manifest that lists them",
      only(
        paths.map((path) => basename(path)),
        expected,
      ) &&
        paths.every((path) => dirname(path) === first.folder) &&
        dirname(first.folder) === screenshots &&
        first.files.every(({ path, viewport }) => widthOf(path) === parseInt(viewport, 10)) &&
        only(
          manifest.files.map(({ file }) => file),
          expected,
        ) &&
        first.manifest === join(first.folder, "screenshots.json"),
      JSON.stringify({ folder: first.folder, files: paths.map((path) => basename(path)), not_run: first.not_run }),
    )
    check(
      "a call whose loads all stayed where they were asked for has an empty redirected in the result and in the manifest",
      first.redirected.length === 0 && manifest.redirected.length === 0,
      JSON.stringify({ result: first.redirected, manifest: manifest.redirected }),
    )
    check(
      "the folders are mode 700 and the files and the manifest mode 600",
      [output, screenshots, first.folder].every((path) => modeOf(path) === 0o700) &&
        [...paths, first.manifest].every((path) => modeOf(path) === 0o600),
      JSON.stringify(
        [output, screenshots, first.folder, ...paths].map((path) => [basename(path), modeOf(path).toString(8)]),
      ),
    )
    const digest = (scheme) => digestOf(join(first.folder, `scheme-${DESKTOP}-${scheme}.png`))
    check(
      "a page that honors the color scheme gives different bytes in light and dark",
      digest("light") !== digest("dark"),
    )

    const before = snapshotOf(first)
    const tall = await shoot(flags, [pageOf("tall")], [DESKTOP], ["light"])
    const [file] = tall.files
    const [entry] = manifestOf(tall).files
    check(
      "a page 20,000 pixels tall is saved 16,384 pixels high and cut, in the result and in the manifest",
      TALL_HEIGHT > MAX_HEIGHT &&
        tall.files.length === 1 &&
        file.height === MAX_HEIGHT &&
        file.cut === true &&
        heightOf(file.path) === MAX_HEIGHT &&
        entry.height === MAX_HEIGHT &&
        entry.cut === true,
      JSON.stringify({ file, entry }),
    )
    check(
      "a second call makes another folder and leaves the first one's files as they were",
      tall.folder !== first.folder && dirname(tall.folder) === screenshots && snapshotOf(first) === before,
      JSON.stringify({ first: first.folder, second: tall.folder }),
    )

    const stopped = await shoot(
      flags,
      [pageOf("clean"), pageOf("redirect"), pageOf("leave-meta"), pageOf("leave-script")],
      [DESKTOP],
      ["light"],
    )
    check(
      "a page that redirects to a host outside the rule, and one that goes there by a meta refresh or by a script, are not_run as redirect_blocked, none of them is in redirected, and the other page is saved",
      stopped.files.length === 1 &&
        stopped.files[0].page === "clean" &&
        only(
          stopped.not_run.map(({ page, reason }) => `${page} ${reason}`),
          ["redirect redirect_blocked", "leave-meta redirect_blocked", "leave-script redirect_blocked"],
        ) &&
        stopped.redirected.length === 0,
      JSON.stringify({ files: stopped.files, not_run: stopped.not_run, redirected: stopped.redirected }),
    )

    const moved = await shoot(
      flags,
      [pageOf("clean"), pageOf("moved-redirect"), pageOf("moved-meta"), pageOf("moved-history")],
      [DESKTOP],
      ["light"],
    )
    check(
      "a page that ended at another address is saved, and the result and the manifest say where it ended",
      moved.files.length === 4 &&
        moved.not_run.length === 0 &&
        only(
          moved.redirected.map(({ page, url }) => `${page} ${url}`),
          [
            `moved-redirect ${origin}${MOVED_TO}`,
            `moved-meta ${origin}${MOVED_TO}`,
            `moved-history ${origin}${SHOWN_ADDRESS}`,
          ],
        ) &&
        moved.redirected.every(({ viewport, color_scheme }) => viewport === DESKTOP && color_scheme === "light") &&
        JSON.stringify(manifestOf(moved).redirected) === JSON.stringify(moved.redirected),
      JSON.stringify({ files: moved.files, not_run: moved.not_run, redirected: moved.redirected }),
    )
    const shotOf = (name) => {
      const file = moved.files.find(({ page }) => page === name)
      return file === undefined ? undefined : digestOf(file.path)
    }
    check(
      "the file of a page that went to another page shows that page",
      shotOf("moved-redirect") !== undefined &&
        shotOf("moved-redirect") === shotOf("moved-meta") &&
        shotOf("moved-redirect") !== shotOf("clean"),
      JSON.stringify(["clean", "moved-redirect", "moved-meta"].map((name) => [name, shotOf(name)])),
    )

    const went = await shoot(flags, [pageOf("clean"), pageOf("went-scroll")], [DESKTOP], ["light"])
    check(
      "a page that goes on to another page while it is read is not_run as navigated with the address, no file of it is saved, it is not in redirected, and the other page is saved",
      went.files.length === 1 &&
        went.files[0].page === "clean" &&
        went.not_run.length === 1 &&
        went.not_run[0].page === "went-scroll" &&
        went.not_run[0].reason === "navigated" &&
        went.not_run[0].detail === `The page went on to ${origin}${WENT_TO} while it was read.` &&
        went.redirected.length === 0 &&
        JSON.stringify(manifestOf(went).not_run) === JSON.stringify(went.not_run),
      JSON.stringify({ files: went.files, not_run: went.not_run, redirected: went.redirected }),
    )

    const resizedFrom = performance.now()
    const resized = await shoot(flags, [pageOf("went-resize"), pageOf("clean")], [DESKTOP], ["light"])
    const resizedMs = Math.round(performance.now() - resizedFrom)
    check(
      "a page that goes on to another page as its screenshot is taken is not_run as navigated with the address, long before the page's time is up, and the page after it is saved",
      resized.files.length === 1 &&
        resized.files[0].page === "clean" &&
        resized.not_run.length === 1 &&
        resized.not_run[0].page === "went-resize" &&
        resized.not_run[0].reason === "navigated" &&
        resized.not_run[0].detail === `The page went on to ${origin}${WENT_TO} while it was read.` &&
        resized.redirected.length === 0 &&
        resizedMs < LONG_BEFORE_MS,
      JSON.stringify({ files: resized.files, not_run: resized.not_run, redirected: resized.redirected, ms: resizedMs }),
    )

    const downloading = await shoot(flags, [pageOf("went-resize-download"), pageOf("clean")], [DESKTOP], ["light"])
    check(
      "a page that starts, as its screenshot is taken, a download that is answered once it has been taken is saved, and so is the page after it",
      downloading.files.length === 2 &&
        downloading.files.some(({ page }) => page === "went-resize-download") &&
        downloading.not_run.length === 0 &&
        downloading.redirected.length === 0,
      JSON.stringify({ files: downloading.files, not_run: downloading.not_run, redirected: downloading.redirected }),
    )

    const nowhere = await shoot(flags, [pageOf("clean"), pageOf("moved-nowhere")], [DESKTOP], ["light"])
    check(
      "a page that went on to an address that does not answer is not_run as load_failed with the error and the address, no file of it is saved, it is not in redirected, and the other page is saved",
      nowhere.files.length === 1 &&
        nowhere.files[0].page === "clean" &&
        nowhere.not_run.length === 1 &&
        nowhere.not_run[0].page === "moved-nowhere" &&
        nowhere.not_run[0].reason === "load_failed" &&
        nowhere.not_run[0].detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
        nowhere.not_run[0].detail.endsWith(` at ${origin}${NO_ANSWER}`) &&
        nowhere.redirected.length === 0 &&
        JSON.stringify(manifestOf(nowhere).not_run) === JSON.stringify(nowhere.not_run),
      JSON.stringify({ files: nowhere.files, not_run: nowhere.not_run, redirected: nowhere.redirected }),
    )

    const refusedFlags = ["--state-dir", dir, "--output-dir", refusedDir]
    const refused = await callTool(TOOL, refusedFlags, { pages: [pageOf("clean")] })
    const run = await runCli(
      ["run", TOOL, "--cwd", ROOT, ...refusedFlags],
      JSON.stringify({ pages: [pageOf("clean")] }),
    )
    check(
      "an output directory inside the state directory is refused as forbidden and nothing is written",
      refused.refused?.code === "forbidden" && run.json.error?.code === "forbidden" && !existsSync(refusedDir),
      JSON.stringify({ target: refused.refused, run: run.json.error }),
    )

    const missing = await runCli(
      ["run", TOOL, "--cwd", ROOT, "--state-dir", emptyState, "--output-dir", output],
      JSON.stringify({ pages: [pageOf("clean")] }),
    )
    const { error } = missing.json
    check(
      "with a state directory that holds no engine the call is refused as not_found with the command",
      error?.code === "not_found" &&
        error.details?.engine_status === "missing" &&
        typeof error.details?.command === "string" &&
        error.details.command.includes("engine install") &&
        error.message.includes(error.details.command),
      JSON.stringify(error),
    )

    const listed = async (...extra) => (await runCli(["list", ...extra])).json.map(({ id }) => id)
    const readOnly = await listed("--read-only")
    check(
      "with --read-only the command line does not list the screenshot tool and still lists the read tool",
      !readOnly.includes(TOOL) && readOnly.includes(READ_TOOL),
      JSON.stringify(readOnly),
    )
  } finally {
    rmSync(output, { recursive: true, force: true })
    rmSync(emptyState, { recursive: true, force: true })
    rmSync(refusedDir, { recursive: true, force: true })
  }
}
