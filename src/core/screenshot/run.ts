import { join } from "node:path"
import { cut } from "../describe"
import { MAX_EXCERPT, REPORT_VERSION } from "../page/limits"
import { loadPages, type LoadedPages } from "../page/load"
import type { LoadPlan } from "../page/plan"
import { redirectedOf, type RedirectedLoad } from "../page/redirected"
import { StepErrors, type ToolContext } from "../tool"
import { SCREENSHOTS_FOLDER, clock, makeFolder, removeIfEmpty, requireOutputDir } from "./folder"
import { engineRefusal } from "./gate"
import { planScreenshots } from "./plan"
import { MANIFEST_NAME, notRunOf, notRunsOf, saveManifest, saveShots, type LoadRead, type LoadSaved } from "./save"
import {
  SCREENSHOT_NOTE,
  type SavedFile,
  type ScreenshotCreateInput,
  type ScreenshotCreateOutput,
  type ScreenshotNotRun,
} from "./schemas"
import { takeShot } from "./take"

/** What each load gave, in the plan's order: its screenshot when it is ready to save, else why it gave none. */
async function readLoads(plan: LoadPlan, pages: LoadedPages): Promise<LoadRead[]> {
  const reads: LoadRead[] = []
  for (const [index, load] of plan.loads.entries()) {
    // The loader answers the request's loads in its order.
    const reply = pages.loads[index]!
    if (reply.outcome !== "loaded") {
      const detail =
        reply.outcome !== "time_limit" && reply.detail !== undefined ? cut(reply.detail, MAX_EXCERPT) : undefined
      reads.push({ ok: false, load, notRun: notRunOf(load, reply.outcome, detail) })
      continue
    }
    const taken = await takeShot(reply.steps[0], pages.scratchDir)
    reads.push(
      taken.ok
        ? { ok: true, load, shot: taken.shot }
        : { ok: false, load, notRun: notRunOf(load, "screenshot_failed", taken.detail) },
    )
  }
  return reads
}

/** The files of a call, in the plan's order, as the result lists them. */
function filesOf(folder: string, loads: readonly LoadSaved[]): SavedFile[] {
  return loads.flatMap((entry) =>
    entry.ok
      ? [
          {
            path: join(folder, entry.name),
            page: entry.load.page.name,
            viewport: entry.load.viewport.label,
            color_scheme: entry.load.colorScheme,
            width: entry.shot.width,
            height: entry.shot.height,
            cut: entry.shot.cut,
          },
        ]
      : [],
  )
}

/** The call's folder and its manifest, which is absent when it could not be written. */
type Where = { folder: string; manifest: string | undefined }

function resultOf(
  plan: LoadPlan,
  files: SavedFile[],
  notRun: ScreenshotNotRun[],
  redirected: RedirectedLoad[],
  where: Where | undefined,
  errors: StepErrors,
): ScreenshotCreateOutput {
  return {
    report_version: REPORT_VERSION,
    viewports: plan.viewports.map(({ label }) => label),
    color_schemes: [...plan.colorSchemes],
    folder: where?.folder ?? null,
    manifest: where?.manifest ?? null,
    files,
    not_run: notRun,
    redirected,
    ...(errors.any && { errors: errors.errors }),
    note: SCREENSHOT_NOTE,
  }
}

/**
 * Saves what the loads gave into a new folder of the call, with a manifest; with
 * nothing to save it makes no folder, and a folder left empty is removed again.
 */
async function save(
  outputDir: string,
  ctx: ToolContext,
  plan: LoadPlan,
  pages: LoadedPages,
): Promise<ScreenshotCreateOutput> {
  const errors = new StepErrors()
  const reads = await readLoads(plan, pages)
  const redirected = redirectedOf(plan.loads, pages.loads)
  if (!reads.some(({ ok }) => ok)) return resultOf(plan, [], notRunsOf(reads), redirected, undefined, errors)

  const time = clock.now()
  const folder = await makeFolder(outputDir, ctx, time, SCREENSHOTS_FOLDER)
  try {
    const loads = await saveShots(folder, reads)
    if (!loads.some(({ ok }) => ok)) {
      await removeIfEmpty(folder)
      return resultOf(plan, [], notRunsOf(loads), redirected, undefined, errors)
    }
    const manifest = await errors.record("manifest", async () => {
      await saveManifest(folder, {
        time,
        browserVersion: pages.browserVersion,
        viewports: plan.viewports.map(({ label }) => label),
        colorSchemes: plan.colorSchemes,
        loads,
        redirected,
      })
      return join(folder, MANIFEST_NAME)
    })
    return resultOf(plan, filesOf(folder, loads), notRunsOf(loads), redirected, { folder, manifest }, errors)
  } catch (error) {
    await removeIfEmpty(folder)
    throw error
  }
}

/**
 * Loads every page at every viewport in every color scheme with one screenshot
 * step each, and saves what the loads gave into a new folder of the call. With
 * no usable browser it throws the gate's `not_found`.
 */
export async function createScreenshots(
  args: ScreenshotCreateInput,
  ctx: ToolContext,
): Promise<ScreenshotCreateOutput> {
  const outputDir = requireOutputDir(ctx)
  const { plan, request } = planScreenshots(args, ctx.options)
  return loadPages(ctx, request, (pages) => {
    if (!pages.available) throw engineRefusal(pages)
    return save(outputDir, ctx, plan, pages)
  })
}
