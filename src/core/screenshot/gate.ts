import { ToolError } from "../errors"
import { checkPagesRequest, engineAvailability, type EngineUnavailable } from "../page/load"
import type { ToolContext } from "../tool"
import { checkOutputDir, requireOutputDir } from "./folder"
import { planScreenshots } from "./plan"
import type { ScreenshotCreateInput } from "./schemas"

/** `not_found` for a browser that cannot be used, with the command a person runs to install it. */
export function engineRefusal(engine: EngineUnavailable): ToolError {
  const state = engine.status === "missing" ? "is not installed" : "is not the one this release pins"
  return new ToolError("not_found", `The browser the page tools use ${state}. Install it: ${engine.command}.`, {
    details: { action: "engine_install", engine_status: engine.status, command: engine.command },
  })
}

/**
 * Refuses a call no approval may let run, in this order: the plan and the
 * request (as `webui_page_read` refuses them), the output directory, and the
 * browser, which must be installed.
 */
export async function gateScreenshots(args: ScreenshotCreateInput, ctx: ToolContext): Promise<void> {
  checkPagesRequest(ctx, planScreenshots(args, ctx.options).request)
  await checkOutputDir(requireOutputDir(ctx), ctx)
  const engine = await engineAvailability(ctx)
  if (!engine.available) throw engineRefusal(engine)
}
