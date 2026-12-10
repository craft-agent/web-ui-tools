import { createdAt } from "../folder"
import { placeText } from "../place"
import type { CompareCounts, ComparedPair, FailedPair, NotRunPair } from "./schemas"

/** The name of the manifest in a call's folder. */
export const MANIFEST_NAME = "comparison.json"

/** What the manifest's `manifest_version` names: the shape of the manifest. */
const MANIFEST_VERSION = 1

/** What the manifest is written from: the whole comparison, uncut. */
export interface ManifestInput {
  readonly time: Date
  /** The real paths of the two directories. */
  readonly baselineDir: string
  readonly currentDir: string
  readonly threshold: number
  readonly counts: CompareCounts
  /** Each pair's `image` is the file's name in the folder, or null. */
  readonly pairs: readonly ComparedPair[]
  readonly onlyBaseline: readonly string[]
  readonly onlyCurrent: readonly string[]
  readonly failed: readonly FailedPair[]
  readonly notRun: readonly NotRunPair[]
}

/** Writes `comparison.json` into `folder`, never over anything. */
export async function saveManifest(folder: string, input: ManifestInput): Promise<void> {
  const manifest = {
    manifest_version: MANIFEST_VERSION,
    created: createdAt(input.time),
    baseline_dir: input.baselineDir,
    current_dir: input.currentDir,
    threshold: input.threshold,
    counts: input.counts,
    pairs: input.pairs,
    only_baseline: input.onlyBaseline,
    only_current: input.onlyCurrent,
    failed: input.failed,
    not_run: input.notRun,
  }
  await placeText(folder, MANIFEST_NAME, `${JSON.stringify(manifest, null, 2)}\n`)
}
