import { join } from "node:path"
import { abortError } from "../../exec"
import { REPORT_VERSION } from "../../page/limits"
import { CALL_BUDGET_MS } from "../../page/load"
import { StepErrors, type ToolContext } from "../../tool"
import { COMPARISONS_FOLDER, clock, makeFolder, removeIfEmpty } from "../folder"
import { fitResult } from "./fit"
import { resolveCompare, type ResolvedCompare } from "./gate"
import { saveSheet } from "./image"
import { MANIFEST_NAME, saveManifest } from "./manifest"
import { pairNames, type Pairing } from "./names"
import { readPair, type PairRead } from "./pair"
import {
  COMPARE_NOTE,
  type ComparedPair,
  type CompareCounts,
  type FailedPair,
  type NotRunPair,
  type ScreenshotCompareInput,
  type ScreenshotCompareOutput,
} from "./schemas"

/** The time the call's budget is measured with, in milliseconds; only a test changes it. */
export const budget = { now: (): number => Date.now() }

/** What going through the pairs gave: each pair compared, each that could not be, and each not reached. */
interface Walked {
  readonly pairs: ComparedPair[]
  readonly failed: FailedPair[]
  readonly notRun: NotRunPair[]
}

/** The folder a call makes for its images, which is made when the first is about to be saved. */
interface Made {
  folder?: { readonly path: string; readonly time: Date }
}

/** Orders two different names by code unit. */
function byName(a: string, b: string): number {
  return a < b ? -1 : 1
}

/** The pairs, changed ones first by share descending and then name, then unchanged ones by name. */
function orderPairs(pairs: readonly ComparedPair[]): ComparedPair[] {
  const changed = pairs.filter(({ changed_pixels }) => changed_pixels > 0)
  const unchanged = pairs.filter(({ changed_pixels }) => changed_pixels === 0)
  changed.sort((a, b) => b.changed_ratio - a.changed_ratio || byName(a.name, b.name))
  unchanged.sort((a, b) => byName(a.name, b.name))
  return [...changed, ...unchanged]
}

/** The call's folder, made now when it is not yet. */
async function folderOf(made: Made, resolved: ResolvedCompare, ctx: ToolContext): Promise<string> {
  if (made.folder === undefined) {
    const time = clock.now()
    made.folder = { path: await makeFolder(resolved.outputDir, ctx, time, COMPARISONS_FOLDER), time }
  }
  return made.folder.path
}

/** Saves the image of a changed pair; a failure is recorded under `images` and the pair keeps its counts without one. */
async function saveImage(
  read: Extract<PairRead, { ok: true }>,
  resolved: ResolvedCompare,
  ctx: ToolContext,
  errors: StepErrors,
  made: Made,
): Promise<string | null> {
  const { name } = read.counts
  const saved = await errors.record("images", async () => {
    const folder = await folderOf(made, resolved, ctx)
    await saveSheet(folder, name, read.baseline, read.current, resolved.threshold, ctx.signal)
    return name
  })
  return saved ?? null
}

/**
 * Goes through the pairs in sorted order: each is read and counted, and an image is saved for each that changed.
 * Before each pair an aborted signal stops the call, and once the call's time is spent that pair and every later
 * one are left as not run.
 */
async function walk(
  resolved: ResolvedCompare,
  pairing: Pairing,
  ctx: ToolContext,
  errors: StepErrors,
  made: Made,
): Promise<Walked> {
  const dirs = { baseline: resolved.baselineDir, current: resolved.currentDir }
  const walked: Walked = { pairs: [], failed: [], notRun: [] }
  const started = budget.now()
  for (const [index, name] of pairing.both.entries()) {
    if (ctx.signal?.aborted) throw abortError(ctx.signal)
    if (budget.now() - started >= CALL_BUDGET_MS) {
      for (const left of pairing.both.slice(index)) walked.notRun.push({ name: left, reason: "time_limit" })
      break
    }
    const read = await readPair(dirs, name, resolved.threshold)
    if (!read.ok) {
      walked.failed.push(read.failed)
    } else {
      const changed = read.counts.changed_pixels > 0
      const image = changed ? await saveImage(read, resolved, ctx, errors, made) : null
      walked.pairs.push({ ...read.counts, image })
    }
  }
  return walked
}

/** How many entries each list of the comparison holds. */
function countsOf(walked: Walked, pairing: Pairing): CompareCounts {
  const changed = walked.pairs.filter(({ changed_pixels }) => changed_pixels > 0).length
  return {
    changed,
    unchanged: walked.pairs.length - changed,
    only_baseline: pairing.onlyBaseline.length,
    only_current: pairing.onlyCurrent.length,
    failed: walked.failed.length,
    not_run: walked.notRun.length,
  }
}

/**
 * Writes `comparison.json` when at least one image was saved, and removes the call's folder when it was made and
 * ended up with nothing in it. Gives the manifest's path, or undefined when there is none.
 */
async function finishFolder(
  resolved: ResolvedCompare,
  pairing: Pairing,
  walked: Walked,
  counts: CompareCounts,
  errors: StepErrors,
  made: Made,
): Promise<string | undefined> {
  const { folder } = made
  if (folder === undefined) return undefined
  if (!walked.pairs.some(({ image }) => image !== null)) {
    await removeIfEmpty(folder.path)
    delete made.folder
    return undefined
  }
  return errors.record("manifest", async () => {
    await saveManifest(folder.path, {
      time: folder.time,
      baselineDir: resolved.baselineDir,
      currentDir: resolved.currentDir,
      threshold: resolved.threshold,
      counts,
      pairs: orderPairs(walked.pairs),
      onlyBaseline: pairing.onlyBaseline,
      onlyCurrent: pairing.onlyCurrent,
      failed: walked.failed,
      notRun: walked.notRun,
    })
    return join(folder.path, MANIFEST_NAME)
  })
}

/**
 * Compares the screenshots of two directories by name and saves an image of each pair that changed in a new folder
 * of the output directory, with `comparison.json`. A call with no change makes nothing; a call that throws after its
 * folder was made removes the folder when it is empty. Throws ToolError for what the gate refuses, and the abort
 * error for an aborted signal.
 */
export async function compareScreenshots(
  args: ScreenshotCompareInput,
  ctx: ToolContext,
): Promise<ScreenshotCompareOutput> {
  const resolved = await resolveCompare(args, ctx)
  const pairing = pairNames(resolved.baselineNames, resolved.currentNames)
  const errors = new StepErrors()
  const made: Made = {}
  try {
    const walked = await walk(resolved, pairing, ctx, errors, made)
    const counts = countsOf(walked, pairing)
    const manifest = await finishFolder(resolved, pairing, walked, counts, errors, made)
    const folder = made.folder?.path
    return fitResult({
      report_version: REPORT_VERSION,
      threshold: resolved.threshold,
      baseline_dir: resolved.baselineDir,
      current_dir: resolved.currentDir,
      folder: folder ?? null,
      manifest: manifest ?? null,
      pairs: orderPairs(walked.pairs).map((pair) => ({
        ...pair,
        image: folder !== undefined && pair.image !== null ? join(folder, pair.image) : null,
      })),
      only_baseline: [...pairing.onlyBaseline],
      only_current: [...pairing.onlyCurrent],
      failed: walked.failed,
      not_run: walked.notRun,
      counts,
      ...(errors.any && { errors: errors.errors }),
      note: COMPARE_NOTE,
    })
  } catch (error) {
    if (made.folder !== undefined) await removeIfEmpty(made.folder.path)
    throw error
  }
}
