import type { PlannedLoad } from "../page/plan"
import type { RedirectedLoad } from "../page/redirected"
import { createdAt } from "./folder"
import { placeCopy, placeText } from "./place"
import type { ScreenshotNotRun } from "./schemas"
import type { TakenShot } from "./take"

/** The name of the manifest in a call's folder. */
export const MANIFEST_NAME = "screenshots.json"
/** What the manifest's `manifest_version` names: the shape of the manifest. */
const MANIFEST_VERSION = 1
/** The sentence that says a screenshot was taken and could not be saved. */
const SAVE_FAILED = "The screenshot could not be saved to the output directory."

/** What one load gave: a screenshot to save, or the reason it gave none. */
export type LoadRead =
  { ok: true; load: PlannedLoad; shot: TakenShot } | { ok: false; load: PlannedLoad; notRun: ScreenshotNotRun }

/** What became of one load: a file saved under its final name, or the reason it gave none. */
export type LoadSaved =
  | { ok: true; load: PlannedLoad; shot: TakenShot; name: string }
  | { ok: false; load: PlannedLoad; notRun: ScreenshotNotRun }

/** The `not_run` entry of a load. */
export function notRunOf(load: PlannedLoad, reason: ScreenshotNotRun["reason"], detail?: string): ScreenshotNotRun {
  return {
    reason,
    page: load.page.name,
    viewport: load.viewport.label,
    color_scheme: load.colorScheme,
    ...(detail !== undefined && { detail }),
  }
}

/** The loads that gave no file, with their reasons, in the order given. */
export function notRunsOf(loads: readonly (LoadRead | LoadSaved)[]): ScreenshotNotRun[] {
  return loads.flatMap((entry) => (entry.ok ? [] : [entry.notRun]))
}

/** The final name of a load's file: `<page>-<viewport>-<scheme>.png`. */
function fileNameOf(load: PlannedLoad): string {
  return `${load.page.name}-${load.viewport.label}-${load.colorScheme}.png`
}

/** Saves each read screenshot into `folder` under its final name; one that cannot be saved becomes `screenshot_failed` and the others go on. */
export async function saveShots(folder: string, reads: readonly LoadRead[]): Promise<LoadSaved[]> {
  const saved: LoadSaved[] = []
  for (const read of reads) {
    if (!read.ok) {
      saved.push(read)
      continue
    }
    const name = fileNameOf(read.load)
    try {
      await placeCopy(folder, name, read.shot.path)
      saved.push({ ...read, name })
    } catch {
      saved.push({ ok: false, load: read.load, notRun: notRunOf(read.load, "screenshot_failed", SAVE_FAILED) })
    }
  }
  return saved
}

/** What the manifest is written from. */
export type ManifestInput = {
  time: Date
  browserVersion: string
  viewports: readonly string[]
  colorSchemes: readonly string[]
  loads: readonly LoadSaved[]
  redirected: readonly RedirectedLoad[]
}

/** Writes `screenshots.json` into `folder`, never over anything. */
export async function saveManifest(folder: string, input: ManifestInput): Promise<void> {
  const files = input.loads.flatMap((entry) =>
    entry.ok
      ? [
          {
            file: entry.name,
            page: entry.load.page.name,
            url: entry.load.page.url,
            viewport: entry.load.viewport.label,
            color_scheme: entry.load.colorScheme,
            width: entry.shot.width,
            height: entry.shot.height,
            cut: entry.shot.cut,
          },
        ]
      : [],
  )
  const manifest = {
    manifest_version: MANIFEST_VERSION,
    created: createdAt(input.time),
    browser_version: input.browserVersion,
    viewports: input.viewports,
    color_schemes: input.colorSchemes,
    files,
    not_run: notRunsOf(input.loads),
    redirected: input.redirected,
  }
  await placeText(folder, MANIFEST_NAME, `${JSON.stringify(manifest, null, 2)}\n`)
}
