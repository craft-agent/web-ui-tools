import type { ToolContext } from "../../tool"
import { readImageFile } from "../file"
import { measurePixels } from "../measure"
import { IMAGE_NOTE, type DeepWritable, type ImageReadInput, type ImageReadOutput } from "../schemas"
import { decodeOrRefuse, headOf, storedOf } from "./head"

/** What the pixels of the image file at `args.path` hold; an image that is no PNG gives its type and size only. */
export async function measureImage(args: ImageReadInput, ctx: ToolContext): Promise<ImageReadOutput> {
  const file = await readImageFile(args.path, ctx)
  const head = headOf(file)
  if (file.kind.type !== "png") {
    return { ...head, not_run: [{ measure: "pixels", reason: "not_png" }], note: IMAGE_NOTE }
  }
  const { header, rgba } = decodeOrRefuse(file.bytes)
  const measures = measurePixels(
    { width: header.width, height: header.height, rgba },
    {
      tolerance: args.tolerance,
      gap: args.gap,
      minContrast: args.min_contrast,
      centerTolerance: args.center_tolerance,
    },
  )
  return { ...head, stored: storedOf(header), ...(measures as DeepWritable<typeof measures>), note: IMAGE_NOTE }
}
