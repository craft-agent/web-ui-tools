import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { VIEWPORTS, viewportOf } from "./measure-load.mjs"

/** The source that holds the check's default viewports. */
const VIEWPORT_SOURCE = new URL("../src/core/page/viewport.ts", import.meta.url)

test("VIEWPORTS is the list the check takes when a call names none", () => {
  const literal = /DEFAULT_VIEWPORTS: readonly string\[\] = (\[[^\]]*\])/.exec(readFileSync(VIEWPORT_SOURCE, "utf8"))[1]
  expect(JSON.parse(literal)).toEqual(VIEWPORTS)
})

describe("viewportOf", () => {
  test("reads the size and whether the device is a touch device", () => {
    expect(viewportOf("1440x900")).toEqual({ width: 1440, height: 900, touch: false })
    expect(viewportOf("375x812-touch")).toEqual({ width: 375, height: 812, touch: true })
  })

  test.each(["1440", "1440x900-Touch", " 1440x900", "axb"])("rejects %s", (label) => {
    expect(() => viewportOf(label)).toThrow("not a viewport")
  })
})
