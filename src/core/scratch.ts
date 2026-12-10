import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

/** How often the removal of the scratch directory is tried again, and how long apart in milliseconds. */
const SCRATCH_REMOVAL_RETRIES = 3
const SCRATCH_REMOVAL_DELAY_MS = 200

/**
 * Makes a private directory (mode 700) under the system's temporary directory, named from `prefix`, and gives `work` its
 * real path. The directory and all in it are removed when `work` has returned, thrown or been aborted.
 */
export async function withScratch<T>(prefix: string, work: (dir: string) => Promise<T>): Promise<T> {
  const made = await mkdtemp(join(tmpdir(), prefix))
  try {
    return await work(await realpath(made))
  } finally {
    // A program that is being stopped may still write into the directory for a moment, so the removal is tried again.
    await rm(made, {
      recursive: true,
      force: true,
      maxRetries: SCRATCH_REMOVAL_RETRIES,
      retryDelay: SCRATCH_REMOVAL_DELAY_MS,
    }).catch(() => {})
  }
}
