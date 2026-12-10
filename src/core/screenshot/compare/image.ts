import { abortError } from "../../exec"
import type { PngImage } from "../../png/decode"
import { createPngWriter } from "../../png/writer"
import { placeWritten } from "../place"
import { rectangleOf } from "./pixels"
import { composeSheet, sheetSize } from "./sheet"

/**
 * Saves the image of a changed pair as `name` in `folder`, composed in bands and written as it is made, never
 * over a file that is there. An aborted `signal` stops it between bands with the abort error; any other failure is
 * `internal_error` with no path in its message. Whatever happens, the file's handle is closed, the writer is
 * torn down and the temporary name is gone.
 */
export async function saveSheet(
  folder: string,
  name: string,
  baseline: PngImage,
  current: PngImage,
  threshold: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  const size = sheetSize(rectangleOf(baseline.header, current.header))
  try {
    await placeWritten(folder, name, async (file) => {
      const writer = createPngWriter({ ...size, channels: 3 }, (bytes) => file.writeFile(bytes))
      try {
        await composeSheet(baseline, current, threshold, async (rows) => {
          if (signal?.aborted) throw abortError(signal)
          await writer.write(rows)
        })
        await writer.end()
      } catch (error) {
        // `end` rejects and destroys the writer's stream when rows are missing.
        await writer.end().catch(() => undefined)
        throw error
      }
    })
  } catch (error) {
    if (signal?.aborted) throw abortError(signal)
    throw error
  }
}
