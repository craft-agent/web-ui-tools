import { withScratch } from "../../scratch"
import type { ToolContext } from "../../tool"
import { readImageFile } from "../file"
import { backgroundOfPixels } from "../measure"
import { foregroundMask } from "../measure/foreground"
import { budget } from "../ocr/budget"
import { cutReadings } from "../ocr/cut"
import { canRun, chooseEngines } from "../ocr/engines"
import { findStrings } from "../ocr/find"
import { FOREGROUND, ORIGINAL, coversHalf, writeForeground, writeOriginal, type OcrImageName } from "../ocr/images"
import { makeRuns, type Runs } from "../ocr/sequence"
import { ocrLanguagesOf, ocrProgramOf, tesseractPathOf } from "../ocr/settings"
import { TEXT_NOTE, type ImageNotRun, type ImageReadInput, type ImageReadOutput, type Stored } from "../schemas"
import { decodeOrRefuse, headOf, storedOf, type ImageHead } from "./head"

/** The prefix of the name of the scratch directory a call writes its images in, under the system's temporary directory. */
export const SCRATCH_PREFIX = "ocr-"

/** What a result of `text` holds whatever the runs gave: the head, how the file stores its samples, and the call's choices. */
interface TextFrame {
  readonly head: ImageHead
  readonly stored?: Stored
  readonly languages: readonly string[]
  readonly find: readonly string[]
}

/** The result of `text` from what the runs gave, with `find` searched in the readings as read and then the cuts made. */
function resultOf(frame: TextFrame, runs: Runs): ImageReadOutput {
  return cutReadings({
    ...frame.head,
    ...(frame.stored !== undefined && { stored: frame.stored }),
    languages: [...frame.languages],
    readings: runs.readings,
    failed: runs.failed,
    not_run: runs.notRun,
    find: findStrings(runs.readings, frame.find),
    note: TEXT_NOTE,
  })
}

/** The result of a call that made no run, with `notRun` as the reason. */
function unreadResult(frame: TextFrame, notRun: readonly ImageNotRun[]): ImageReadOutput {
  return resultOf(frame, { readings: [], failed: [], notRun: [...notRun] })
}

/**
 * Reads the image file at `args.path` through the OCR engines that are there, and looks for the strings of `args.find`
 * in what they read. Only a PNG is read: each engine is handed PNG files this call writes into a scratch directory of
 * its own, which is removed when the call ends, and never the file as it came.
 */
export async function textImage(args: ImageReadInput, ctx: ToolContext): Promise<ImageReadOutput> {
  const started = budget.now()
  const file = await readImageFile(args.path, ctx)
  // Reading the settings first refuses a setting that is no usable value before anything runs.
  tesseractPathOf(ctx.options)
  const program = ocrProgramOf(ctx.options)
  const languages = ocrLanguagesOf(args.languages, ctx.options)
  const frame: TextFrame = { head: headOf(file), languages, find: args.find ?? [] }
  if (file.kind.type !== "png") return unreadResult(frame, [{ reason: "not_png" }])
  const { header, rgba } = decodeOrRefuse(file.bytes)
  const withStored: TextFrame = { ...frame, stored: storedOf(header) }
  const engines = await chooseEngines(ctx, languages, program)
  if (!canRun(engines)) return unreadResult(withStored, engines.notRun)
  const size = { width: header.width, height: header.height }
  const { mask, pixels: foregroundPixels } = foregroundMask(rgba, backgroundOfPixels(rgba), args.tolerance ?? 0)
  const hasForeground = coversHalf(foregroundPixels, size.width * size.height)
  const notRun: ImageNotRun[] = [...engines.notRun]
  if (!hasForeground) notRun.push({ image: FOREGROUND, reason: "no_background" })
  const runs = await withScratch(SCRATCH_PREFIX, async (dir) => {
    const images: Partial<Record<OcrImageName, string>> = {
      [ORIGINAL]: await writeOriginal(dir, { ...size, rgba }),
    }
    if (hasForeground) images[FOREGROUND] = await writeForeground(dir, size, mask)
    return makeRuns({ engines, languages, images, dir, signal: ctx.signal, started })
  })
  return resultOf(withStored, { ...runs, notRun: [...notRun, ...runs.notRun] })
}
