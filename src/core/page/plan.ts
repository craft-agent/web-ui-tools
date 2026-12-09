import { ToolError } from "../errors"
import type { ToolOptions } from "../tool"
import { checkLoadCount, type PageLoad } from "./load"
import type { DriverStep } from "./protocol"
import { colorSchemesOf, viewportsOf, type ColorScheme, type Viewport } from "./viewport"

/** A page as a call names it. */
export type NamedPage = { readonly name: string; readonly url: string }

/** One page at one viewport in one color scheme. */
export type PlannedLoad = {
  /** `load-<n>`, with n from 1 in the plan's order. */
  readonly id: string
  readonly page: NamedPage
  readonly viewport: Viewport
  readonly colorScheme: ColorScheme
}

/** What a call loads: the viewports and color schemes it settled on, and every load they make. */
export type LoadPlan = {
  readonly viewports: readonly Viewport[]
  readonly colorSchemes: readonly ColorScheme[]
  readonly loads: readonly PlannedLoad[]
}

/** The arguments a plan is made from. */
export type PlanInput = {
  readonly pages: readonly NamedPage[]
  readonly viewports?: readonly string[]
  readonly color_schemes?: readonly string[]
}

/** The loads of a call: every page at every viewport in every color scheme, by page, then viewport, then scheme. */
export function planLoads(input: PlanInput, options: ToolOptions | undefined): LoadPlan {
  const seen = new Set<string>()
  for (const { name } of input.pages) {
    if (seen.has(name)) {
      throw new ToolError("invalid_argument", `The page name "${name}" is used twice; a name is unique in a call.`)
    }
    seen.add(name)
  }
  const viewports = viewportsOf(input.viewports, options)
  const colorSchemes = colorSchemesOf(input.color_schemes, options)
  checkLoadCount(input.pages.length * viewports.length * colorSchemes.length)
  const loads: PlannedLoad[] = []
  for (const page of input.pages) {
    for (const viewport of viewports) {
      for (const colorScheme of colorSchemes) {
        loads.push({ id: `load-${loads.length + 1}`, page, viewport, colorScheme })
      }
    }
  }
  return { viewports, colorSchemes, loads }
}

/** The loader's loads for a plan, in the plan's order. */
export function pageLoadsOf(
  plan: LoadPlan,
  each: { waitFor?: string; steps?: (load: PlannedLoad) => readonly DriverStep[] } = {},
): PageLoad[] {
  return plan.loads.map((load) => {
    const steps = each.steps?.(load) ?? []
    return {
      id: load.id,
      url: load.page.url,
      viewport: { width: load.viewport.width, height: load.viewport.height },
      colorScheme: load.colorScheme,
      touch: load.viewport.touch,
      ...(each.waitFor !== undefined && { waitFor: each.waitFor }),
      ...(steps.length > 0 && { steps }),
    }
  })
}
