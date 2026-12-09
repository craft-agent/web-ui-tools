import { chmod, lstat, open } from "node:fs/promises"
import { join } from "node:path"
import { isRecord } from "../core/describe"
import type { JsonValue } from "../core/errors"
import {
  MAX_SCREENSHOT_HEIGHT,
  MAX_VALUE_BYTES,
  replyText,
  type DriverStep,
  type DriverStepResult,
} from "../core/page/protocol"
import { errorLine, withTimeout } from "./failure"
import type { Page } from "./library"

/** What a step runs on, and how long it may still take. */
export type StepEnv = {
  page: Page
  /** The directory a screenshot is written to; an absolute path. */
  scratchDir: string
  /** The scripts the request carries, by the name a step gives them. */
  sources: Readonly<Record<string, string>>
  /** The milliseconds left to the run. */
  remaining: () => number
}

/** The only key the driver ever presses. */
const TAB_KEY = "Tab"
/** The mode of a screenshot, which can show whatever the page holds. */
const SCREENSHOT_MODE = 0o600
const TOO_LARGE = "The value is too large."
const NO_SIZE = "The page's size could not be read."
const NOT_A_PNG = "The screenshot is not a PNG image."

/** The bytes every PNG file starts with. */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** The bytes of a PNG file that hold its signature, the `IHDR` chunk's length and tag, its width and its height. */
const PNG_HEADER_BYTES = 24
const PNG_TAG_OFFSET = 12
const PNG_WIDTH_OFFSET = 16
const PNG_HEIGHT_OFFSET = 20

/** The full size of the page: the larger of the document's and the body's scroll size, and at least the viewport. */
const PAGE_SIZE_EXPRESSION = `(() => {
  const root = document.documentElement
  const body = document.body
  return {
    width: Math.max(root.scrollWidth, body ? body.scrollWidth : 0, window.innerWidth),
    height: Math.max(root.scrollHeight, body ? body.scrollHeight : 0, window.innerHeight),
  }
})()`

type StepOf<K extends DriverStep["kind"]> = Extract<DriverStep, { kind: K }>

/** The value as JSON carries it, and the bytes taken so far including it; throws when that is more than a step may take. */
function bounded(value: unknown, taken: number): { value: JsonValue; bytes: number } {
  const text = JSON.stringify(value ?? null) ?? "null"
  const bytes = taken + Buffer.byteLength(text)
  if (bytes > MAX_VALUE_BYTES) throw new Error(TOO_LARGE)
  return { value: JSON.parse(text) as JsonValue, bytes }
}

/** Runs the library's call within what is left of the run's time. */
function timed<T>(env: StepEnv, start: () => Promise<T>): Promise<T> {
  return withTimeout(start, env.remaining())
}

/** The function a script calls to run a source, whose module-loader names (`define`, `module`, `exports`) are left undefined. */
function runnerOf(source: string): string {
  return `() => { ((define, module, exports) => {\n${source}\n})() }`
}

async function evaluateStep(env: StepEnv, step: StepOf<"evaluate">): Promise<DriverStepResult> {
  const args = [JSON.stringify(step.arg ?? null)]
  if (step.source !== undefined) {
    const source = Object.hasOwn(env.sources, step.source) ? env.sources[step.source] : undefined
    if (source === undefined) {
      return { ok: false, kind: "evaluate", error: `The request holds no source named ${step.source}.` }
    }
    args.push(runnerOf(source))
  }
  const result = await timed(env, () => env.page.evaluate(`(${step.script})(${args.join(", ")})`))
  return { ok: true, kind: "evaluate", value: bounded(result, 0).value }
}

async function tabStep(env: StepEnv, step: StepOf<"tab">): Promise<DriverStepResult> {
  const values: JsonValue[] = []
  let bytes = 0
  let presses = 0
  while (presses < step.max) {
    await timed(env, () => env.page.keyboard.press(TAB_KEY))
    presses += 1
    const taken = bounded(await timed(env, () => env.page.evaluate(`(${step.script})()`)), bytes)
    bytes = taken.bytes
    values.push(taken.value)
    if (isRecord(taken.value) && taken.value.done === true) break
  }
  return { ok: true, kind: "tab", values, presses }
}

/** The page's full size in whole pixels. */
async function pageSize(env: StepEnv): Promise<{ width: number; height: number }> {
  const size = await timed(env, () => env.page.evaluate(PAGE_SIZE_EXPRESSION))
  if (!isRecord(size) || !Number.isFinite(size.width) || !Number.isFinite(size.height)) throw new Error(NO_SIZE)
  return { width: Math.ceil(Number(size.width)), height: Math.ceil(Number(size.height)) }
}

/** The width and height a PNG file's header gives. */
async function readPngSize(path: string): Promise<{ width: number; height: number }> {
  const file = await open(path, "r")
  try {
    const header = Buffer.alloc(PNG_HEADER_BYTES)
    const { bytesRead } = await file.read(header, 0, PNG_HEADER_BYTES, 0)
    const isPng =
      bytesRead === PNG_HEADER_BYTES &&
      header.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) &&
      header.toString("latin1", PNG_TAG_OFFSET, PNG_WIDTH_OFFSET) === "IHDR"
    if (!isPng) throw new Error(NOT_A_PNG)
    return { width: header.readUInt32BE(PNG_WIDTH_OFFSET), height: header.readUInt32BE(PNG_HEIGHT_OFFSET) }
  } finally {
    await file.close()
  }
}

async function screenshotStep(env: StepEnv, step: StepOf<"screenshot">): Promise<DriverStepResult> {
  const path = join(env.scratchDir, `${step.name}.png`)
  if (
    await lstat(path).then(
      () => true,
      () => false,
    )
  ) {
    throw new Error(`A screenshot named ${step.name} was already taken.`)
  }
  const size = await pageSize(env)
  const cut = size.height > MAX_SCREENSHOT_HEIGHT
  const clip = cut ? { x: 0, y: 0, width: size.width, height: MAX_SCREENSHOT_HEIGHT } : undefined
  await timed(env, () =>
    env.page.screenshot({ path, fullPage: true, animations: "disabled", caret: "hide", ...(clip && { clip }) }),
  )
  await chmod(path, SCREENSHOT_MODE)
  return { ok: true, kind: "screenshot", path, ...(await readPngSize(path)), cut }
}

/** Runs one step; a step that fails, or outlives the run's time, is a result like any other, never a throw. */
export async function runStep(env: StepEnv, step: DriverStep): Promise<DriverStepResult> {
  try {
    switch (step.kind) {
      case "evaluate":
        return await evaluateStep(env, step)
      case "tab":
        return await tabStep(env, step)
      case "screenshot":
        return await screenshotStep(env, step)
    }
  } catch (error) {
    return { ok: false, kind: step.kind, error: replyText(errorLine(error)) }
  }
}
