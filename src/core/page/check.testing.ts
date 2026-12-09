import type { JsonValue } from "../errors"
import { invoke } from "../tool"
import { FAKE_BROWSER_VERSION, loadedReply, loaderSetup, type LoaderSetup } from "./load.testing"
import { DRIVER_PROTOCOL, MIN_VIEWPORT, type DriverLoadReply, type DriverStepResult } from "./protocol"
import { pageRead } from "./read"
import type { PageReadInput } from "./schemas"

/** The page of a call that names one, on the local machine. */
export const HOME_URL = "http://localhost:3000/"
/** The viewport a call that names one is held to. */
export const DESKTOP = "1280x800"
/** A second viewport, for a call that names two. */
export const PHONE = "375x812-touch"

/** The driver result of counting frame boxes. */
export function framesResult(frames = 0): DriverStepResult {
  return { ok: true, kind: "evaluate", value: { frames } }
}

/** The driver result of measuring overflow, clean unless patched. */
export function overflowResult(patch: Record<string, JsonValue> = {}): DriverStepResult {
  return {
    ok: true,
    kind: "evaluate",
    value: { layoutWidth: MIN_VIEWPORT, contentWidth: MIN_VIEWPORT, offenders: [], more: 0, ...patch },
  }
}

/** The driver result of reading images, clean unless patched. */
export function imagesResult(patch: Record<string, JsonValue> = {}): DriverStepResult {
  return { ok: true, kind: "evaluate", value: { broken: [], brokenMore: 0, loading: [], loadingMore: 0, ...patch } }
}

/** An evaluate step that did not give a value. */
export function stepError(error: string): DriverStepResult {
  return { ok: false, kind: "evaluate", error }
}

export function checkStepResults({
  frames = framesResult(),
  overflow = overflowResult(),
  images = imagesResult(),
}: Partial<Record<"frames" | "overflow" | "images", DriverStepResult>> = {}): DriverStepResult[] {
  return [frames, overflow, images]
}

/** A `check` call of one page at one viewport in one color scheme, with the given arguments over it. */
export function checkArgs(patch: Partial<PageReadInput> = {}): PageReadInput {
  return {
    method: "check",
    pages: [{ name: "home", url: HOME_URL }],
    viewports: [DESKTOP],
    color_schemes: ["light"],
    ...patch,
  }
}

/** What the driver says of the `n`th load of a call (from 1) that went well, with the given fields over it. */
export function loadReply(n: number, patch: Partial<DriverLoadReply> = {}): DriverLoadReply {
  const steps = patch.outcome === undefined || patch.outcome === "loaded" ? checkStepResults() : []
  return { ...loadedReply(`load-${n}`), steps, ...patch }
}

/** What the driver says of `count` loads, the fields of each from `make`. */
export function loadReplies(count: number, make: (index: number) => Partial<DriverLoadReply>): DriverLoadReply[] {
  return Array.from({ length: count }, (_, index) => loadReply(index + 1, make(index)))
}

/** Makes the fake driver host answer with `replies`, then calls `webui_page_read` with `args`. */
export async function checked(
  replies: readonly DriverLoadReply[],
  args: PageReadInput = checkArgs(),
  setup?: LoaderSetup,
) {
  const { ctx, host } = setup ?? (await loaderSetup())
  await host.reply({ protocol: DRIVER_PROTOCOL, browser_version: FAKE_BROWSER_VERSION, loads: replies })
  return invoke(pageRead, args, ctx)
}

/** The number of code points in a text. */
export function pointsOf(text: string): number {
  return Array.from(text).length
}
