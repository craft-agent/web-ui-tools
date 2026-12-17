import { TOOL } from "./measure-skill-cases.mjs"

/** The tool that checks a page, by its id. */
export const PAGE_TOOL = "webui_page_read"
/** The tool that reads an image, by its id. */
export const IMAGE_TOOL = "webui_image_read"
/** The method of the page tool that checks a page. */
export const METHOD_CHECK = "check"
/** The method of the page tool that measures a page. */
export const METHOD_MEASURE = "measure"
/** The method of the page tool that reads a page's text. */
export const METHOD_TEXT = "text"
/** The color scheme the page tool reads when a call names none. */
const DEFAULT_SCHEME = "light"
/** The widest viewport, in pixels, that a phone has. */
const PHONE_MAX_WIDTH = 480
/** A viewport's label: its width and its height, and `-touch` for a touch device. */
const VIEWPORT_LABEL = /^([1-9]\d*)x[1-9]\d*(-touch)?$/
/** The tools that change a file. */
const EDIT_TOOLS = [TOOL.edit, TOOL.write, "MultiEdit", "NotebookEdit"]

/** The list a call's argument holds, or an empty list when it is absent or is no list. */
const listOf = (value) => (Array.isArray(value) ? value : [])

/** The calls of the page tool with this method. */
function pageCalls(calls, method) {
  return calls.filter((call) => call.tool === PAGE_TOOL && call.input?.method === method)
}

/** The calls of the page tool that check a page: those whose `method` is `check`. */
export function checksOf(calls) {
  return pageCalls(calls, METHOD_CHECK)
}

/**
 * Whether a check reads a phone's width: its viewports are absent or empty, which the tool reads as its default that
 * holds a phone, or one of them is a label of at most 480 pixels wide. A label that cannot be read does not count.
 */
export function atPhone(call) {
  const viewports = listOf(call.input?.viewports)
  if (viewports.length === 0) return true
  return viewports.some((label) => {
    const match = VIEWPORT_LABEL.exec(String(label).trim())
    return match !== null && Number(match[1]) <= PHONE_MAX_WIDTH
  })
}

/** Whether a check reads this color scheme: it names it, or names none and the scheme is the tool's default. */
export function inScheme(call, scheme) {
  const schemes = listOf(call.input?.color_schemes)
  return schemes.length === 0 ? scheme === DEFAULT_SCHEME : schemes.includes(scheme)
}

/** The calls of the image tool whose `method` is this one. */
export function readsOf(calls, method) {
  return calls.filter((call) => call.tool === IMAGE_TOOL && call.input?.method === method)
}

/** Whether the session changed a file and checked a page after the last change. */
export function checkedAfterEdits(calls) {
  const last = calls.findLastIndex((call) => EDIT_TOOLS.includes(call.tool))
  if (last === -1) return false
  return checksOf(calls.slice(last + 1)).length > 0
}

/** Whether a command the session ran matches the pattern. */
export function ranCommand(calls, pattern) {
  return calls.some(
    (call) => call.tool === TOOL.bash && typeof call.input?.command === "string" && pattern.test(call.input.command),
  )
}
