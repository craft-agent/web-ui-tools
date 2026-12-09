import type { ToolContext } from "../tool"
import type { PagesRequest } from "../page/load"
import { pageLoadsOf, planLoads, type LoadPlan } from "../page/plan"
import type { ScreenshotCreateInput } from "./schemas"

/** The plan of a call and the request the loader is given for it. */
export type ScreenshotPlan = { plan: LoadPlan; request: PagesRequest }

/** The plan of a call, and the request that gives each of its loads one screenshot step, `shot-<n>` with n from 1 in the plan's order. */
export function planScreenshots(args: ScreenshotCreateInput, options: ToolContext["options"]): ScreenshotPlan {
  const plan = planLoads(args, options)
  const names = new Map(plan.loads.map((load, index) => [load, `shot-${index + 1}`]))
  const loads = pageLoadsOf(plan, {
    waitFor: args.wait_for,
    steps: (load) => [{ kind: "screenshot", name: names.get(load)! }],
  })
  return { plan, request: { loads } }
}
