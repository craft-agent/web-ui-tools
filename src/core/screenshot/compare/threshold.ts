import { ToolError } from "../../errors"
import type { ToolOptions } from "../../tool"

/** The name of the setting that gives the threshold of a comparison when a call names none. */
export const COMPARE_THRESHOLD_OPTION = "compare_threshold"

/** The largest threshold: a channel of a pixel differs by at most this much. */
export const MAX_THRESHOLD = 255

/** The threshold of a call: the argument when given, else the `compare_threshold` setting, else 0; a setting that is no whole number from 0 to 255 is `invalid_argument` whether or not the argument overrides it. */
export function thresholdOf(given: number | undefined, options: ToolOptions | undefined): number {
  const setting = options?.[COMPARE_THRESHOLD_OPTION]
  if (
    setting !== undefined &&
    !(typeof setting === "number" && Number.isInteger(setting) && setting >= 0 && setting <= MAX_THRESHOLD)
  ) {
    throw new ToolError(
      "invalid_argument",
      `The ${COMPARE_THRESHOLD_OPTION} setting must be a whole number from 0 to ${MAX_THRESHOLD}.`,
      { details: { setting: COMPARE_THRESHOLD_OPTION } },
    )
  }
  return given ?? (setting as number | undefined) ?? 0
}
