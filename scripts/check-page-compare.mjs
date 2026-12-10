/** The lines of `check-page.mjs` for `webui_screenshot_compare`, called the way the Hermes plugin calls a tool that writes. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { DESKTOP, TOUCH, callTool, runCli } from "./check-page-call.mjs"
import { READ_TOOL, digestOf, heightOf, modeOf, shoot, widthOf } from "./check-page-screenshots.mjs"
import { check } from "./check-shared.mjs"

/** The tool a call runs. */
const TOOL = "webui_screenshot_compare"
/** The folder of the output directory that a comparison saves its images in. */
const COMPARISONS_FOLDER = "comparisons"
/** The margin the sheet leaves around its panels: a copy of `MARGIN` in `src/core/screenshot/compare/sheet.ts`, which a plain script cannot import. */
const MARGIN = 16
/** The height of the strip with the panels' names: a copy of `STRIP_HEIGHT` in `src/core/screenshot/compare/sheet.ts`. */
const STRIP_HEIGHT = 24
/** How many panels a sheet has, the baseline, the current screenshot and their difference: the length of `PANEL_NAMES` in `src/core/screenshot/compare/sheet.ts`. */
const PANELS = 3
/** The width the sheet adds to its panels: one margin before, between and after them. */
const SHEET_MARGINS = MARGIN * (PANELS + 1)
/** The height the sheet adds to its panels: a margin above and below the strip, and the strip. */
const SHEET_STRIP = MARGIN * 2 + STRIP_HEIGHT
/** The first eight bytes of every PNG file. */
const PNG_SIGNATURE = "89504e470d0a1a0a"

/** The paths under a directory, each with its digest and modification time, as one text. */
function snapshotOf(dir) {
  const walk = (path) =>
    readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
      const child = join(path, entry.name)
      return entry.isDirectory() ? walk(child) : [[child, digestOf(child), statSync(child).mtimeMs]]
    })
  return JSON.stringify(walk(dir))
}

/** Whether the file starts with the signature of a PNG. */
const isPng = (path) => readFileSync(path).subarray(0, 8).toString("hex") === PNG_SIGNATURE

/** The result of a comparison, or the failure that stopped it. */
async function compare(flags, baselineDir, currentDir) {
  const { status, result, error, refused } = await callTool(TOOL, flags, {
    baseline_dir: baselineDir,
    current_dir: currentDir,
  })
  if (status !== 0 || result === undefined) throw new Error(`The command failed: ${JSON.stringify(refused ?? error)}`)
  return result
}

/** Prints the lines for the comparison tool. */
export async function checkCompare(dir, origin) {
  const output = mkdtempSync(join(tmpdir(), "web-ui-compare-"))
  const emptyState = mkdtempSync(join(tmpdir(), "web-ui-compare-no-engine-"))
  const outside = mkdtempSync(join(tmpdir(), "web-ui-compare-outside-"))
  const flags = ["--state-dir", dir, "--output-dir", output]
  const comparisons = join(output, COMPARISONS_FOLDER)
  const page = (name, path = name) => ({ name, url: `${origin}/${path}` })
  /** Takes the pages once, in a new folder of the output directory. */
  const take = async (pages, viewports) => (await shoot(flags, pages, viewports, ["light"])).folder
  try {
    const sizes = [DESKTOP, TOUCH]
    const first = await take([page("clean"), page("scheme")], sizes)
    const second = await take([page("clean"), page("scheme")], sizes)
    const same = await compare(flags, first, second)
    const files = readdirSync(first).filter((name) => name.endsWith(".png"))
    check(
      "an unchanged page taken twice compares as unchanged, and nothing is saved",
      files.length === 4 &&
        same.counts.changed === 0 &&
        same.counts.unchanged === files.length &&
        same.failed.length === 0 &&
        same.not_run.length === 0 &&
        same.only_baseline.length === 0 &&
        same.only_current.length === 0 &&
        same.folder === null &&
        same.manifest === null &&
        !existsSync(comparisons),
      JSON.stringify({ counts: same.counts, folder: same.folder, manifest: same.manifest, files }),
    )

    const before = await take([page("page", "clean")], [DESKTOP])
    const after = await take([page("page", "scheme")], [DESKTOP])
    const snapshots = [snapshotOf(before), snapshotOf(after)]
    const changed = await compare(flags, before, after)
    const [pair] = changed.pairs
    const baselinePng = join(before, pair.name)
    const currentPng = join(after, pair.name)
    const wide = Math.max(widthOf(baselinePng), widthOf(currentPng))
    const tall = Math.max(heightOf(baselinePng), heightOf(currentPng))
    const manifest = changed.manifest === null ? {} : JSON.parse(readFileSync(changed.manifest, "utf8"))
    check(
      "a page that changed between two calls is reported with its counts and an image of the three panels",
      changed.pairs.length === 1 &&
        changed.counts.changed === 1 &&
        pair.changed_pixels > 0 &&
        pair.changed_pixels <= pair.pixels &&
        pair.changed_ratio === Number((pair.changed_pixels / pair.pixels).toPrecision(6)) &&
        pair.image !== null &&
        dirname(pair.image) === changed.folder &&
        dirname(changed.folder) === comparisons &&
        basename(pair.image) === pair.name &&
        isPng(pair.image) &&
        widthOf(pair.image) === PANELS * wide + SHEET_MARGINS &&
        heightOf(pair.image) === tall + SHEET_STRIP &&
        changed.manifest === join(changed.folder, "comparison.json") &&
        manifest.pairs?.length === 1 &&
        manifest.pairs[0].name === pair.name &&
        manifest.pairs[0].image === pair.name,
      JSON.stringify({ pair, folder: changed.folder, wide, tall, manifest: manifest.pairs }),
    )
    check(
      "nothing is written into the two directories",
      snapshotOf(before) === snapshots[0] && snapshotOf(after) === snapshots[1],
      JSON.stringify({ baseline: before, current: after }),
    )

    const small = await take([page("page", "clean")], [DESKTOP])
    const long = await take([page("page", "tall")], [DESKTOP])
    const sized = await compare(flags, small, long)
    const [mixed] = sized.pairs
    const smallPng = join(small, mixed.name)
    const longPng = join(long, mixed.name)
    const sizeOf = (path) => ({ width: widthOf(path), height: heightOf(path) })
    check(
      "a pair of different sizes reports both sizes and the rectangle that covers them",
      sized.pairs.length === 1 &&
        mixed.baseline.height !== mixed.current.height &&
        JSON.stringify(mixed.baseline) === JSON.stringify(sizeOf(smallPng)) &&
        JSON.stringify(mixed.current) === JSON.stringify(sizeOf(longPng)) &&
        mixed.pixels ===
          Math.max(mixed.baseline.width, mixed.current.width) * Math.max(mixed.baseline.height, mixed.current.height),
      JSON.stringify({ pair: mixed, baseline: sizeOf(smallPng), current: sizeOf(longPng) }),
    )

    const saved = [changed, sized].flatMap(({ folder, manifest: path, pairs }) => [
      folder,
      path,
      ...pairs.map(({ image }) => image),
    ])
    check(
      "the folders of a comparison are mode 700 and its files mode 600",
      modeOf(comparisons) === 0o700 &&
        saved
          .filter((path) => path !== null)
          .every((path) => modeOf(path) === (path === changed.folder || path === sized.folder ? 0o700 : 0o600)),
      JSON.stringify([comparisons, ...saved].map((path) => [basename(path), modeOf(path).toString(8)])),
    )

    const listing = readdirSync(comparisons)
    const [left, right] = ["left", "right"].map((name) => join(outside, name))
    mkdirSync(left)
    mkdirSync(right)
    const input = { baseline_dir: left, current_dir: right }
    const refused = await callTool(TOOL, flags, input)
    const accepted = await callTool(TOOL, [...flags, "--image-dirs", outside], input)
    check(
      "a directory outside those a call may read is refused as forbidden and nothing is created, and the image_dirs setting accepts it",
      refused.refused?.code === "forbidden" &&
        refused.refused.details?.setting === "image_dirs" &&
        JSON.stringify(readdirSync(comparisons)) === JSON.stringify(listing) &&
        accepted.refused === undefined &&
        accepted.status === 0 &&
        accepted.result?.pairs.length === 0 &&
        accepted.result.folder === null,
      JSON.stringify({
        refused: refused.refused,
        accepted: accepted.refused ?? accepted.error ?? accepted.result?.counts,
      }),
    )

    const noEngine = await compare(["--state-dir", emptyState, "--output-dir", output], first, second)
    check(
      "with a state directory that holds no engine the comparison still runs",
      JSON.stringify(noEngine.counts) === JSON.stringify(same.counts),
      JSON.stringify(noEngine.counts),
    )

    const listed = (await runCli(["list", "--read-only"])).json.map(({ id }) => id)
    check(
      "with --read-only the command line does not list the compare tool and still lists the read tool",
      !listed.includes(TOOL) && listed.includes(READ_TOOL),
      JSON.stringify(listed),
    )
  } finally {
    rmSync(output, { recursive: true, force: true })
    rmSync(emptyState, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
}
