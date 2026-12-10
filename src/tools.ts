import { imageRead, pageRead, screenshotCompare, screenshotCreate, type ToolSpec } from "./core"

/** Every tool spec of the package; entry points register their tools from this list. */
export const ALL_TOOLS: ToolSpec[] = [pageRead, screenshotCreate, screenshotCompare, imageRead]
