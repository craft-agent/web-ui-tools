import { callTool } from "./check-page-call.mjs"
import { SCHEME } from "./measure-load.mjs"
import { firstLine } from "./measure-shared.mjs"

/** The tool that saves the screenshots. */
const CREATE = "webui_screenshot_create"
/** The tool that compares two folders of them. */
const COMPARE = "webui_screenshot_compare"
/** The threshold of every comparison: any difference counts. */
const THRESHOLD = 0
/** What a refusal that asks for the engine says its action is. */
const ENGINE_ACTION = "engine_install"

/** What a call of a tool that writes gave, as `{ result }`, or `{ failed }` with why; ends with `notRun` set when the engine is not there. */
async function takenFrom(tool, flags, input) {
  let reply
  try {
    reply = await callTool(tool, flags, input)
  } catch (error) {
    return { failed: `no_reply: ${firstLine(error.message)}` }
  }
  const failure = reply.refused ?? reply.error
  if (failure?.details?.action === ENGINE_ACTION) throw Object.assign(new Error(failure.message), { notRun: true })
  if (reply.result !== undefined) return { result: reply.result }
  return { failed: `${failure?.code ?? "no_result"}: ${firstLine(failure?.message ?? "no result")}` }
}

/**
 * The two calls the screenshots are made with, saving under `outputDir` and keeping to the state directory `state`:
 * `create(pages, viewports)` saves the pages in the light scheme, and `compare(baselineDir, currentDir)` compares two
 * folders at a threshold of 0. Each gives `{ result }` or `{ failed }`.
 */
export function screenshotCalls(state, outputDir) {
  const flags = ["--state-dir", state, "--output-dir", outputDir]
  return {
    create: (pages, viewports) => takenFrom(CREATE, flags, { pages, viewports, color_schemes: [SCHEME] }),
    compare: (baselineDir, currentDir) =>
      takenFrom(COMPARE, flags, { baseline_dir: baselineDir, current_dir: currentDir, threshold: THRESHOLD }),
  }
}
