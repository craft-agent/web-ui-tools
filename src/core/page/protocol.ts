import { z } from "zod"
import { cut } from "../describe"
import type { JsonValue } from "../errors"
import { MAX_PAGE_HOSTS } from "./hosts"

/** The version of the request and the reply; a driver of another version is not spoken to. */
export const DRIVER_PROTOCOL = 5
/** How many loads one request holds: the conventions' 24 loads in all. */
export const MAX_LOADS = 24
/** How many named scripts one request carries for its steps. */
export const MAX_SOURCES = 4
/** The UTF-16 units one named script may take. */
export const MAX_SOURCE_UNITS = 2_000_000
/** How many steps one load runs. */
export const MAX_STEPS = 16
/** How many presses one tab step makes. */
export const MAX_TAB_PRESSES = 200
/** How many entries of each kind a load's reply holds. */
export const MAX_ENTRIES = 50
/** The code point budget of any text or URL in a reply, including an ellipsis when cut. */
export const MAX_TEXT = 300
/** How many bytes of JSON one evaluated value may take. */
export const MAX_VALUE_BYTES = 262_144
/** The tallest screenshot in pixels, as the conventions give it; a taller page is cut there. */
export const MAX_SCREENSHOT_HEIGHT = 16_384
/** The smallest viewport side in pixels, as the conventions give it. */
export const MIN_VIEWPORT = 240
/** The largest viewport side in pixels, as the conventions give it. */
export const MAX_VIEWPORT = 2_560
/** The status from which an answer is an HTTP error. */
export const ERROR_STATUS = 400

/** The fewest and the most milliseconds a page may take to be ready. */
const PAGE_TIMEOUT_MS = { min: 1_000, max: 120_000 }
/** The fewest and the most milliseconds a whole request may take. */
const DEADLINE_MS = { min: 1_000, max: 600_000 }
/** How many characters a load's id may have. */
const MAX_ID_LENGTH = 120
/** How many characters the `wait_for` of a load may have. */
export const MAX_WAIT_FOR_LENGTH = 500
/** A screenshot's name: a file name part, lower case, without a path. */
const SCREENSHOT_NAME = /^[a-z0-9][a-z0-9_.-]{0,99}$/
/** The name of a script a request carries, which a step names. */
const SOURCE_NAME = /^[a-z][a-z0-9_]{0,39}$/
const sourceName = z.string().regex(SOURCE_NAME)
/** The UTF-16 units a text of a reply may take: a generous ceiling for MAX_TEXT code points. */
const MAX_TEXT_UNITS = 4 * MAX_TEXT
/** The UTF-16 units a path in a reply may take. */
const MAX_PATH_UNITS = 4_096
/** How many kinds of request one blocked host lists. */
export const MAX_KINDS = 20

/** A recursive schema for a value JSON can carry. */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
)

/** One step a load runs after the page is ready. */
export const stepSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("evaluate"),
    script: z.string().min(1),
    arg: jsonValueSchema.optional(),
    source: sourceName.optional(),
  }),
  z.strictObject({
    kind: z.literal("tab"),
    max: z.int().min(1).max(MAX_TAB_PRESSES),
    script: z.string().min(1),
  }),
  z.strictObject({ kind: z.literal("screenshot"), name: z.string().regex(SCREENSHOT_NAME) }),
])

const viewportSide = z.int().min(MIN_VIEWPORT).max(MAX_VIEWPORT)

/** One page to load, at one viewport and color scheme. */
export const loadSchema = z.strictObject({
  id: z.string().min(1).max(MAX_ID_LENGTH),
  url: z.string().min(1),
  viewport: z.strictObject({ width: viewportSide, height: viewportSide }),
  color_scheme: z.enum(["light", "dark"]),
  reduced_motion: z.boolean(),
  touch: z.boolean(),
  wait_for: z.string().min(1).max(MAX_WAIT_FOR_LENGTH).optional(),
  warm_up: z.boolean(),
  steps: z.array(stepSchema).max(MAX_STEPS),
})

/** What the loader writes to the driver's standard input. */
export const driverRequestSchema = z
  .strictObject({
    protocol: z.literal(DRIVER_PROTOCOL),
    engine_dir: z.string().min(1),
    scratch_dir: z.string().min(1),
    hosts: z.array(z.string()).min(1).max(MAX_PAGE_HOSTS),
    page_timeout_ms: z.int().min(PAGE_TIMEOUT_MS.min).max(PAGE_TIMEOUT_MS.max),
    deadline_ms: z.int().min(DEADLINE_MS.min).max(DEADLINE_MS.max),
    sandbox: z.boolean(),
    sources: z
      .record(sourceName, z.string().min(1).max(MAX_SOURCE_UNITS))
      .refine((sources) => Object.keys(sources).length <= MAX_SOURCES, { message: `At most ${MAX_SOURCES} sources.` })
      .optional(),
    loads: z.array(loadSchema).min(1).max(MAX_LOADS),
  })
  .refine((request) => new Set(request.loads.map((load) => load.id)).size === request.loads.length, {
    message: "Load ids are unique within a request.",
    path: ["loads"],
  })

const text = z.string().max(MAX_TEXT_UNITS)
const entries = <T extends z.ZodType>(entry: T) => z.array(entry).max(MAX_ENTRIES)
const count = z.int()

/** What one step gave back, or why it failed. */
export const stepResultSchema = z.union([
  z.strictObject({ ok: z.literal(true), kind: z.literal("evaluate"), value: jsonValueSchema }),
  z.strictObject({
    ok: z.literal(true),
    kind: z.literal("tab"),
    values: z.array(jsonValueSchema).max(MAX_TAB_PRESSES),
    presses: count,
  }),
  z.strictObject({
    ok: z.literal(true),
    kind: z.literal("screenshot"),
    path: z.string().max(MAX_PATH_UNITS),
    width: count,
    height: count,
    cut: z.boolean(),
  }),
  z.strictObject({ ok: z.literal(false), kind: z.enum(["evaluate", "tab", "screenshot"]), error: text }),
])

const cutCount = count.positive().optional()

/** What the driver saw of one load. */
export const loadReplySchema = z.strictObject({
  id: text,
  outcome: z.enum(["loaded", "load_failed", "redirect_blocked", "navigated", "time_limit"]),
  detail: text.optional(),
  status: count.nullable(),
  final_url: text.nullable(),
  redirects: entries(text),
  /** The address the page was at when the load ended, when that is not the address the load asked for. */
  redirected_to: text.nullable(),
  /**
   * The HTTP errors of the documents the page went on to by itself before it was read, each with the address that
   * answered, in the order they came. The answer to the load's own navigation is `status`.
   */
  went_on_statuses: entries(z.strictObject({ url: text, status: count })),
  ready: z.strictObject({
    selector: z.enum(["found", "missing"]).nullable(),
    quiet: z.boolean(),
    warmed: z.boolean(),
  }),
  console: entries(z.strictObject({ type: text, text, url: text.nullable() })),
  page_errors: entries(text),
  http_failures: entries(z.strictObject({ url: text, status: count, kind: text })),
  failed_requests: entries(z.strictObject({ url: text, error: text, kind: text })),
  blocked: entries(z.strictObject({ host: text, port: count, count, kinds: z.array(text).max(MAX_KINDS) })),
  dismissed: z.strictObject({ dialogs: count, downloads: count, popups: count }),
  steps: z.array(stepResultSchema).max(MAX_STEPS),
  cut: z.strictObject({
    console: cutCount,
    page_errors: cutCount,
    http_failures: cutCount,
    failed_requests: cutCount,
    blocked: cutCount,
    redirects: cutCount,
    went_on_statuses: cutCount,
  }),
})

/** What the driver writes to its standard output. */
export const driverReplySchema = z.strictObject({
  protocol: z.literal(DRIVER_PROTOCOL),
  browser_version: text,
  loads: z.array(loadReplySchema).max(MAX_LOADS),
})

export type DriverStep = z.infer<typeof stepSchema>
export type DriverLoad = z.infer<typeof loadSchema>
export type DriverRequest = z.infer<typeof driverRequestSchema>
export type DriverStepResult = z.infer<typeof stepResultSchema>
export type DriverLoadReply = z.infer<typeof loadReplySchema>
export type DriverReply = z.infer<typeof driverReplySchema>

/** The text cut to MAX_TEXT code points, with an ellipsis when cut. */
export function replyText(value: string): string {
  return cut(value, MAX_TEXT)
}

/** The first `MAX_ENTRIES` of a list, and how many were left out. */
export function replyEntries<T>(items: readonly T[]): { kept: T[]; left: number } {
  return { kept: items.slice(0, MAX_ENTRIES), left: Math.max(0, items.length - MAX_ENTRIES) }
}
