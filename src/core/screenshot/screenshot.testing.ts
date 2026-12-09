import { Buffer } from "node:buffer"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { tempDir } from "../engine/engine.testing"
import { DESKTOP, HOME_URL, loadReply } from "../page/check.testing"
import { DRIVER_PROTOCOL, type DriverLoadReply, type DriverStepResult } from "../page/protocol"
import { FAKE_BROWSER_VERSION, SCRATCH, loaderSetup, type LoaderSetup } from "../page/load.testing"
import type { ToolContext } from "../tool"
import { clock } from "./folder"
import type { ScreenshotCreateInput } from "./schemas"

/** A call's setup: the loader's, with an output directory that does not exist yet. */
export type ScreenshotSetup = LoaderSetup & { outputDir: string; ctx: ToolContext & { outputDir: string } }

/** The bytes every PNG file starts with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** The time the tests that name a folder run at. */
export const AT = "2026-01-02T03:04:05Z"
/** The folder that time names. */
export const STAMP = "20260102-030405"

/** A file that starts as a PNG does and ends with `tag`, so a test tells one from another. */
export function pngOf(tag: string): Buffer {
  return Buffer.concat([Buffer.from(PNG_SIGNATURE), Buffer.from(tag)])
}

/** A call's setup, over a fake driver host, with an output directory under a new directory that is not made yet. */
export async function screenshotSetup(options: ToolContext["options"] = undefined): Promise<ScreenshotSetup> {
  const setup = await loaderSetup(options)
  const outputDir = join(await tempDir(), "out")
  return { ...setup, outputDir, ctx: { ...setup.ctx, outputDir } }
}

/** The arguments of a call of one page at one viewport in one color scheme, with the given ones over them. */
export function createArgs(patch: Partial<ScreenshotCreateInput> = {}): ScreenshotCreateInput {
  return { pages: [{ name: "home", url: HOME_URL }], viewports: [DESKTOP], color_schemes: ["light"], ...patch }
}

/** What the driver says of a screenshot it took of the `n`th load, in the scratch directory under the name `shot-<n>`. */
export function shotStep(n: number, patch: Partial<Extract<DriverStepResult, { kind: "screenshot" }>> = {}) {
  return {
    ok: true,
    kind: "screenshot",
    path: `${SCRATCH}/shot-${n}.png`,
    width: 1280,
    height: 800,
    cut: false,
    ...patch,
  } as const
}

/** What the driver says of the `n`th load, which went well and gave a screenshot, with the given fields over it. */
export function shotReply(n: number, patch: Partial<DriverLoadReply> = {}): DriverLoadReply {
  return loadReply(n, { steps: [shotStep(n)], ...patch })
}

/** Makes the fake driver host leave `shot-<n>.png` for each of `count` loads and answer that each went well. */
export async function answerShots(setup: LoaderSetup, count: number): Promise<void> {
  for (let n = 1; n <= count; n++) await setup.host.leave(`shot-${n}.png`, pngOf(`shot ${n}`))
  await answerWith(
    setup,
    Array.from({ length: count }, (_, index) => shotReply(index + 1)),
  )
}

/** Makes the fake driver host answer with the given loads. */
export function answerWith(setup: LoaderSetup, loads: readonly DriverLoadReply[]): Promise<void> {
  return setup.host.reply({ protocol: DRIVER_PROTOCOL, browser_version: FAKE_BROWSER_VERSION, loads })
}

/** The names in a directory, sorted. */
export async function namesIn(dir: string): Promise<string[]> {
  return (await readdir(dir)).sort()
}

/** The JSON of a file. */
export async function jsonOf(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"))
}

/** The clock at `iso` for the call that follows; `restoreClock` puts the real one back. */
export function setClock(iso: string): void {
  clock.now = () => new Date(iso)
}

/** The real clock. */
export function restoreClock(): void {
  clock.now = () => new Date()
}
