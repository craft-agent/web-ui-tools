import { cut } from "../describe"
import type { ToolContext } from "../tool"
import { PAGE_CHECK_SPECS } from "./checks"
import type { LoadChecked, PageCheckSpec } from "./checks/spec"
import { DEFAULT_LIMIT, MAX_EXCERPT } from "./limits"
import { loadPages, type EngineUnavailable, type LoadedPages, type PagesRequest } from "./load"
import { pageLoadsOf, planLoads, type LoadPlan } from "./plan"
import { buildReport, type LoadResult } from "./report"
import { PAGE_CHECKS, type NotRun, type PageReadInput, type PageReadOutput } from "./schemas"

/** The plan of a `check` call, and the request the loader is given for it. */
export function planCheck(
  args: PageReadInput,
  options: ToolContext["options"],
): { plan: LoadPlan; request: PagesRequest } {
  const plan = planLoads(args, options)
  return { plan, request: { loads: pageLoadsOf(plan, { waitFor: args.wait_for }) } }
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

/** The checks that run on a load: all of them on a page that is ready, only those that need no ready page on one that failed, none otherwise. */
function specsFor(outcome: LoadChecked["reply"]["outcome"]): readonly PageCheckSpec[] {
  if (outcome === "loaded") return PAGE_CHECK_SPECS
  if (outcome === "load_failed") return PAGE_CHECK_SPECS.filter((spec) => !spec.needsReadyPage)
  return []
}

function checkLoad(input: LoadChecked): LoadResult {
  const { load, reply } = input
  return {
    load,
    checked: specsFor(reply.outcome).map((spec) => ({ check: spec.name, outcome: spec.run(input) })),
    blocked: reply.blocked,
    blockedCut: reply.cut.blocked ?? 0,
  }
}

/** The whole-load entry of `not_run` for a load that did not get ready; `undefined` for one that did. */
function loadNotRun({ load, reply }: LoadChecked): NotRun | undefined {
  const { outcome } = reply
  if (outcome === "loaded") return undefined
  return {
    reason: outcome,
    page: load.page.name,
    viewport: load.viewport.label,
    color_scheme: load.colorScheme,
    ...(outcome !== "time_limit" && reply.detail !== undefined && { detail: cut(reply.detail, MAX_EXCERPT) }),
  }
}

function reportOf(plan: LoadPlan, args: PageReadInput, pages: LoadedPages | EngineUnavailable): PageReadOutput {
  const held = { viewports: plan.viewports, colorSchemes: plan.colorSchemes, limit: args.limit ?? DEFAULT_LIMIT }
  if (!pages.available) return buildReport({ ...held, loads: [], notRun: engineNotRun(pages) })
  const ignoreConsole = args.ignore_console ?? []
  // The loader answers the request's loads in its order.
  const inputs = plan.loads.map((load, index): LoadChecked => ({ load, reply: pages.loads[index]!, ignoreConsole }))
  return buildReport({
    ...held,
    loads: inputs.map(checkLoad),
    notRun: inputs.flatMap((input) => loadNotRun(input) ?? []),
  })
}

/** The method `check`: loads every page at every viewport and color scheme, runs the checks on what each load gave, and reports. */
export async function checkPages(args: PageReadInput, ctx: ToolContext): Promise<PageReadOutput> {
  const { plan, request } = planCheck(args, ctx.options)
  return loadPages(ctx, request, (pages) => reportOf(plan, args, pages))
}
