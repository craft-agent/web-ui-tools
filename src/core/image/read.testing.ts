import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tempDir } from "../engine/engine.testing"
import { encodePng } from "../png/writer"
import { invoke, type ToolContext, type ToolOptions } from "../tool"
import type { MeasuredImage } from "./measure"
import { BYTES_PER_PIXEL } from "./measure/rgba"
import { imageRead } from "./read"
import type { ImageReadInput, ImageReadOutput } from "./schemas"

/** A call's setup: a working directory and the directories the tools keep their own files in, which hold no engine. */
export interface ReadSetup {
  readonly cwd: string
  readonly stateDir: string
  readonly ownDir: string
  readonly ctx: ToolContext
}

/** The name the call's image has unless a test says another. */
export const IMAGE_NAME = "image.png"

/** A call's setup over real temporary directories, with the settings `options` gives. */
export async function readSetup(options: ToolOptions | undefined = undefined): Promise<ReadSetup> {
  const cwd = await tempDir()
  const stateDir = await tempDir()
  const ownDir = await tempDir()
  return { cwd, stateDir, ownDir, ctx: { cwd, stateDir, ownDir, options } }
}

/** The arguments of a call that measures `image.png` of the working directory, with the given ones over them. */
export function readArgs(patch: Partial<ImageReadInput> = {}): ImageReadInput {
  return { method: "measure", path: IMAGE_NAME, ...patch }
}

/** The result of a call with the raw arguments `args` through `invoke`, as an entry point makes it. */
export function callImage(ctx: ToolContext, args: unknown): Promise<ImageReadOutput> {
  return invoke(imageRead, args, ctx)
}

/** The result of the call `readArgs(patch)` through `invoke`. */
export function readImage(ctx: ToolContext, patch: Partial<ImageReadInput> = {}): Promise<ImageReadOutput> {
  return callImage(ctx, readArgs(patch))
}

/** The bytes of `image` as an 8-bit PNG with alpha, written by the package's own writer. */
export function pngOf(image: MeasuredImage): Promise<Uint8Array> {
  return encodePng({ width: image.width, height: image.height, channels: BYTES_PER_PIXEL, data: image.rgba })
}

/** Writes `image` as the PNG file `name` in `dir`, and gives the file's path. */
export async function writePng(dir: string, name: string, image: MeasuredImage): Promise<string> {
  const path = join(dir, name)
  await writeFile(path, await pngOf(image))
  return path
}
