import { cut } from "../describe"
import type { ToolContext } from "../tool"
import { PAGE_CHECK_SPECS } from "./checks"
import { framesNotRun, framesStep } from "./checks/frames"
import type { LoadChecked, PageCheckSpec } from "./checks/spec"
import { DEFAULT_LIMIT, MAX_EXCERPT } from "./limits"
import { loadPages, type EngineUnavailable, type LoadedPages, type PageLoad, type PagesRequest } from "./load"
import { pageLoadsOf, planLoads, type LoadPlan, type PlannedLoad } from "./plan"
import type { DriverLoadReply, DriverStep, DriverStepResult } from "./protocol"
import { redirectedOf } from "./redirected"
import { buildReport, type LoadResult } from "./report"
import { isEngineSource, type EngineSource } from "./sources"
import { PAGE_CHECKS, type NotRun, type PageCheck, type PageReadInput, type PageReadOutput } from "./schemas"

/** A check and the steps it asks for on one load. */
type PlannedCheck = { spec: PageCheckSpec; steps: readonly DriverStep[] }

/** The outcomes of a load that showed something before it stopped: what it printed and asked for is still reported. */
const SHOWED_SOMETHING: ReadonlySet<DriverLoadReply["outcome"]> = new Set([
  "load_failed",
  "redirect_blocked",
  "navigated",
])

type CheckPlan = { plan: LoadPlan; request: PagesRequest }

/** The plan and request, with the steps of each load grouped by the check that reads them. */
type PreparedCheck = CheckPlan & { checks: ReadonlyMap<PlannedLoad, readonly PlannedCheck[]> }

/** The scripts of the engine the loads' steps name, each once. */
function sourcesOf(loads: readonly PageLoad[]): EngineSource[] {
  const names = new Set<EngineSource>()
  for (const { steps = [] } of loads) {
    for (const step of steps) {
      if (step.kind === "evaluate" && step.source !== undefined && isEngineSource(step.source)) names.add(step.source)
    }
  }
  return [...names]
}

function prepareCheck(args: PageReadInput, options: ToolContext["options"]): PreparedCheck {
  const plan = planLoads(args, options)
  const checks = new Map(
    plan.loads.map((load) => [
      load,
      PAGE_CHECK_SPECS.map((spec): PlannedCheck => ({ spec, steps: spec.steps?.(load) ?? [] })),
    ]),
  )
  const loads = pageLoadsOf(plan, {
    waitFor: args.wait_for,
    steps: (load) => [framesStep, ...checks.get(load)!.flatMap(({ steps }) => steps)],
  })
  const sources = sourcesOf(loads)
  return { plan, request: { loads, ...(sources.length > 0 && { sources }) }, checks }
}

/** The plan of a `check` call, and the request the loader is given for it. */
export function planCheck(args: PageReadInput, options: ToolContext["options"]): CheckPlan {
  const { plan, request } = prepareCheck(args, options)
  return { plan, request }
}

/** Every check as not run, for an engine that cannot be used, with the command that installs it. */
function engineNotRun(engine: EngineUnavailable): NotRun[] {
  return PAGE_CHECKS.map((check) => ({
    check,
    reason: engine.status === "missing" ? "engine_missing" : "engine_mismatch",
    ...(engine.reason !== undefined && { detail: engine.reason }),
    action: engine.command,
  }))
}

/** Each check that can run gets its own step results in request order. */
function checkLoad(input: Omit<LoadChecked, "steps">, planned: readonly PlannedCheck[]) {
  const { load, reply } = input
  const { outcome } = reply
  const place = {
    page: load.page.name,
    viewport: load.viewport.label,
    color_scheme: load.colorScheme,
  }
  const results = reply.steps.values()
  const takeStepResult = ({ kind }: DriverStep): DriverStepResult => {
    const next = results.next()
    return next.done ? { ok: false, kind, error: "The step did not run." } : next.value
  }
  const notRun: NotRun[] = []
  if (outcome === "loaded") {
    const frames = framesNotRun(takeStepResult(framesStep))
    if (frames !== undefined) notRun.push({ ...frames, ...place })
  } else {
    notRun.push({
      reason: outcome,
      ...place,
      ...(outcome !== "time_limit" && reply.detail !== undefined && { detail: cut(reply.detail, MAX_EXCERPT) }),
    })
  }

  const checked: LoadResult["checked"][number][] = []
  const unfinished = new Map<PageCheck, NotRun[]>()
  for (const { spec, steps } of planned) {
    if (outcome !== "loaded" && (spec.needsReadyPage || !SHOWED_SOMETHING.has(outcome))) continue
    const result = spec.run({ ...input, steps: outcome === "loaded" ? steps.map(takeStepResult) : [] })
    if (result.ran) checked.push({ check: spec.name, outcome: result })
    const parts = result.ran ? (result.notRun ?? []) : [result.notRun]
    unfinished.set(
      spec.name,
      parts.map((part) => ({ check: spec.name, ...part, ...place })),
    )
  }
  notRun.push(...PAGE_CHECKS.flatMap((check) => unfinished.get(check) ?? []))
  const result: LoadResult = { load, checked, blocked: reply.blocked, blockedCut: reply.cut.blocked ?? 0 }
  return { result, notRun }
}

function reportOf(
  plan: LoadPlan,
  checks: PreparedCheck["checks"],
  args: PageReadInput,
  pages: LoadedPages | EngineUnavailable,
): PageReadOutput {
  const held = { viewports: plan.viewports, colorSchemes: plan.colorSchemes, limit: args.limit ?? DEFAULT_LIMIT }
  if (!pages.available) return buildReport({ ...held, loads: [], notRun: engineNotRun(pages), redirected: [] })
  const ignoreConsole = args.ignore_console ?? []
  // The loader answers the request's loads in its order.
  const read = plan.loads.map((load, index) =>
    checkLoad({ load, reply: pages.loads[index]!, ignoreConsole }, checks.get(load)!),
  )
  return buildReport({
    ...held,
    loads: read.map(({ result }) => result),
    notRun: read.flatMap(({ notRun }) => notRun),
    redirected: redirectedOf(plan.loads, pages.loads),
  })
}

/** The method `check`: loads every page at every viewport and color scheme, runs the checks on what each load gave, and reports. */
export async function checkPages(args: PageReadInput, ctx: ToolContext): Promise<PageReadOutput> {
  const { plan, request, checks } = prepareCheck(args, ctx.options)
  return loadPages(ctx, request, (pages) => reportOf(plan, checks, args, pages))
}
