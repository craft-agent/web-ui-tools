import { constants } from "node:fs"
import { access, mkdtemp, realpath, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { engineInstallCommand } from "../engine/command"
import { enginePaths, readEngineState, type EngineState } from "../engine/state"
import { ToolError } from "../errors"
import { exitFailure, run } from "../runner"
import type { ToolContext } from "../tool"
import { hostRuleOf, type HostRule } from "./hosts"
import {
  DRIVER_PROTOCOL,
  MAX_LOADS,
  driverReplySchema,
  driverRequestSchema,
  type DriverLoad,
  type DriverLoadReply,
  type DriverReply,
  type DriverRequest,
  type DriverStep,
} from "./protocol"
import { placeholderSources, readSources, type EngineSource } from "./sources"
import { checkPageUrl } from "./url"

/** How long a page has to be ready, in milliseconds: the conventions' 30 seconds. */
export const PAGE_READY_MS = 30_000
/** How long one call's loads may take together, in milliseconds: the conventions' 300 seconds. */
export const CALL_BUDGET_MS = 300_000

/** What the driver is called in messages. */
const DRIVER = "The page driver"
/** The driver, in the package's own directory. */
const DRIVER_PATH = ["dist", "driver.js"] as const
/** The start of the scratch directory's name, under the system's temporary directory. */
const SCRATCH_PREFIX = "pages-"
/** How long past its deadline the driver may run: it ends by itself at the deadline, and the runner's limit stops one that does not. */
const DRIVER_GRACE_MS = 15_000
/** How often the removal of the scratch directory is tried again, and how long apart in milliseconds. */
const SCRATCH_REMOVAL_RETRIES = 3
const SCRATCH_REMOVAL_DELAY_MS = 200
/** The directories the request check stands in for: the real ones exist only once the engine is known to be ready. */
const PLACEHOLDER_DIRS: Directories = { engineDir: "/engine", scratchDir: "/scratch" }

/** One page to load at one viewport and color scheme, with the steps to run on it once it is ready. */
export type PageLoad = {
  /** The caller's key for the load; the reply carries it back. */
  id: string
  url: string
  viewport: { width: number; height: number }
  colorScheme: "light" | "dark"
  /** Emulate a touch device; not when left out. */
  touch?: boolean
  /** Ask the page for reduced motion; asked when left out. */
  reducedMotion?: boolean
  /** A selector the page must show before it counts as ready. */
  waitFor?: string
  /** Scroll through the page to bring in what loads lazily; done when left out. */
  warmUp?: boolean
  steps?: readonly DriverStep[]
}

export type PagesRequest = {
  loads: readonly PageLoad[]
  /** The scripts of the engine the loads' steps name; the loader reads each and sends it once. */
  sources?: readonly EngineSource[]
  /** PAGE_READY_MS when left out. */
  pageTimeoutMs?: number
  /** CALL_BUDGET_MS when left out. */
  budgetMs?: number
}

/** The browser cannot be used: nothing was started. */
export type EngineUnavailable = {
  available: false
  status: "missing" | "mismatch"
  /** Which part of the engine differs; only with `mismatch`. */
  reason?: NonNullable<EngineState["reason"]>
  /** The command a person runs to install the engine, with the state directory it applies to. */
  command: string
}

/**
 * What the loads gave, in the request's order. Screenshots are files of the scratch directory, which exists only
 * while `use` runs; `scratchDir` is its real path.
 */
export type LoadedPages = { available: true; browserVersion: string; scratchDir: string; loads: DriverLoadReply[] }

/** The directories a request names for the driver. */
type Directories = { engineDir: string; scratchDir: string }

/** What a call's context must hold for the loader, which only the entry point knows. */
function supplied<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new ToolError("internal_error", `The entry point did not supply ${name}, which the page loader needs.`)
  }
  return value
}

function driverLoadOf(load: PageLoad): DriverLoad {
  return {
    id: load.id,
    url: load.url,
    viewport: { width: load.viewport.width, height: load.viewport.height },
    color_scheme: load.colorScheme,
    reduced_motion: load.reducedMotion ?? true,
    touch: load.touch ?? false,
    ...(load.waitFor !== undefined && { wait_for: load.waitFor }),
    warm_up: load.warmUp ?? true,
    steps: [...(load.steps ?? [])],
  }
}

function driverRequestOf(
  rule: HostRule,
  request: PagesRequest,
  dirs: Directories,
  sources: Record<string, string>,
): DriverRequest {
  return {
    protocol: DRIVER_PROTOCOL,
    engine_dir: dirs.engineDir,
    scratch_dir: dirs.scratchDir,
    hosts: [...rule.entries],
    page_timeout_ms: request.pageTimeoutMs ?? PAGE_READY_MS,
    deadline_ms: request.budgetMs ?? CALL_BUDGET_MS,
    ...(Object.keys(sources).length > 0 && { sources }),
    loads: request.loads.map(driverLoadOf),
  }
}

/** Refuses a call that makes more than MAX_LOADS loads; throws a ToolError `invalid_argument`. */
export function checkLoadCount(count: number): void {
  if (count > MAX_LOADS) {
    throw new ToolError(
      "invalid_argument",
      `A call makes at most ${MAX_LOADS} loads (pages times viewports times color schemes), not ${count}. Split it into several calls.`,
      { details: { max: MAX_LOADS } },
    )
  }
}

/** Refuses, before anything runs, a request the loader would not carry out; throws a ToolError. */
export function checkPagesRequest(ctx: ToolContext, request: PagesRequest): void {
  if (request.loads.length === 0) {
    throw new ToolError("invalid_argument", "A call loads at least one page.")
  }
  checkLoadCount(request.loads.length)
  const rule = hostRuleOf(ctx.options)
  for (const load of request.loads) checkPageUrl(load.url, rule)
  const parsed = driverRequestSchema.safeParse(
    driverRequestOf(rule, request, PLACEHOLDER_DIRS, placeholderSources(request.sources)),
  )
  if (!parsed.success) {
    const [issue] = parsed.error.issues
    const path = issue!.path.join(".")
    throw new ToolError(
      "invalid_argument",
      `The request is not valid${path === "" ? "" : ` at ${path}`}: ${issue!.message}`,
    )
  }
}

/** The way to use the engine again, when it cannot be used now; undefined when it is ready. */
function unavailableOf(state: EngineState, cli: string, stateDir: string): EngineUnavailable | undefined {
  if (state.status === "ready") return undefined
  return {
    available: false,
    status: state.status,
    ...(state.reason !== undefined && { reason: state.reason }),
    command: engineInstallCommand(cli, stateDir),
  }
}

/** Whether the engine can be used, from files alone; starts nothing. */
export async function engineAvailability(ctx: ToolContext): Promise<{ available: true } | EngineUnavailable> {
  const stateDir = supplied(ctx.stateDir, "stateDir")
  const runtime = supplied(ctx.runtime, "runtime")
  return unavailableOf(await readEngineState(stateDir), runtime.cli, stateDir) ?? { available: true }
}

async function requireDriver(driver: string): Promise<void> {
  try {
    if ((await stat(driver)).isFile()) {
      await access(driver, constants.R_OK)
      return
    }
  } catch {
    // Reported below, the same way as a directory.
  }
  throw new ToolError("internal_error", `${DRIVER} is missing from the package: ${driver}.`)
}

function unreadableReply(): ToolError {
  return new ToolError("upstream_error", `${DRIVER}'s reply is not one the loader reads.`, {
    details: { program: DRIVER },
  })
}

/** The driver's reply, once it is one the loader reads and answers the request's loads in order. */
function readReply(stdout: string, request: DriverRequest): DriverReply {
  let json: unknown
  try {
    json = JSON.parse(stdout)
  } catch {
    throw unreadableReply()
  }
  const parsed = driverReplySchema.safeParse(json)
  if (!parsed.success) throw unreadableReply()
  const answered = parsed.data.loads.map((load) => load.id)
  if (answered.length !== request.loads.length || answered.some((id, index) => id !== request.loads[index]!.id)) {
    throw unreadableReply()
  }
  return parsed.data
}

/**
 * Loads the pages through the driver and hands what they gave to `use`. With no usable engine nothing is started and `use` gets
 * that instead. The scratch directory is removed when `use` has returned or thrown.
 *
 * `driverGraceMs` is how long past the request's budget the driver may run before it is stopped; only a test changes it.
 */
export async function loadPages<T>(
  ctx: ToolContext,
  request: PagesRequest,
  use: (pages: LoadedPages | EngineUnavailable) => Promise<T> | T,
  driverGraceMs = DRIVER_GRACE_MS,
): Promise<T> {
  const stateDir = supplied(ctx.stateDir, "stateDir")
  const ownDir = supplied(ctx.ownDir, "ownDir")
  const runtime = supplied(ctx.runtime, "runtime")
  checkPagesRequest(ctx, request)

  const state = await readEngineState(stateDir)
  const unavailable = unavailableOf(state, runtime.cli, stateDir)
  if (unavailable) return use(unavailable)

  const driver = join(ownDir, ...DRIVER_PATH)
  await requireDriver(driver)
  const paths = enginePaths(stateDir)
  const sources = await readSources(request.sources ?? [], paths, engineInstallCommand(runtime.cli, stateDir))

  const made = await mkdtemp(join(tmpdir(), SCRATCH_PREFIX))
  try {
    const scratchDir = await realpath(made)
    const driverRequest = driverRequestOf(
      hostRuleOf(ctx.options),
      request,
      { engineDir: paths.dir, scratchDir },
      sources,
    )
    // A ready state always names the Node the install ran under.
    const result = await run([state.node!, driver], {
      env: runtime.env,
      stdin: JSON.stringify(driverRequest),
      set: { PLAYWRIGHT_BROWSERS_PATH: paths.browsers, TMPDIR: scratchDir },
      cwd: scratchDir,
      signal: ctx.signal,
      name: DRIVER,
      timeoutMs: driverRequest.deadline_ms + driverGraceMs,
    })
    if (result.code !== 0) throw exitFailure(result, DRIVER)
    const reply = readReply(result.stdout, driverRequest)
    return await use({ available: true, browserVersion: reply.browser_version, scratchDir, loads: reply.loads })
  } finally {
    // A browser that is being stopped may still write into its profile for a moment, so the removal is tried again.
    await rm(made, {
      recursive: true,
      force: true,
      maxRetries: SCRATCH_REMOVAL_RETRIES,
      retryDelay: SCRATCH_REMOVAL_DELAY_MS,
    }).catch(() => {})
  }
}
