import { describe, expect, test } from "bun:test"
import { ToolError } from "../../errors"
import { COMPARE_THRESHOLD_OPTION, thresholdOf } from "./threshold"

/** The error `thresholdOf` throws, or a failure of the test when it throws none. */
function refusal(given: number | undefined, setting: unknown): ToolError {
  try {
    thresholdOf(given, { [COMPARE_THRESHOLD_OPTION]: setting as number })
  } catch (error) {
    if (error instanceof ToolError) return error
    throw error
  }
  throw new Error("no error")
}

describe("thresholdOf", () => {
  test.each([
    [undefined, undefined, 0],
    [undefined, 12, 12],
    [3, undefined, 3],
    [3, 12, 3],
    [0, 12, 0],
    [255, 0, 255],
    [undefined, 255, 255],
  ])("an argument of %p and a setting of %p give %p", (given, setting, expected) => {
    const options = setting === undefined ? undefined : { [COMPARE_THRESHOLD_OPTION]: setting }
    expect(thresholdOf(given, options)).toBe(expected)
  })

  test("takes no options as no setting", () => {
    expect(thresholdOf(undefined, {})).toBe(0)
    expect(thresholdOf(undefined, undefined)).toBe(0)
  })

  test.each([["7"], [1.5], [256], [-1], [Number.NaN], [true], [["1"]]])(
    "a setting of %p is invalid_argument naming the setting, whether or not the argument overrides it",
    (setting) => {
      for (const given of [undefined, 3]) {
        const error = refusal(given, setting)
        expect(error.code).toBe("invalid_argument")
        expect(error.details).toEqual({ setting: COMPARE_THRESHOLD_OPTION })
      }
    },
  )
})
