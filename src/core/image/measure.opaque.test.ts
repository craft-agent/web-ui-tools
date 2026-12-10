import { describe, expect, test } from "bun:test"
import { measurePixels } from "./measure"
import { fillBlock, flat, pixelOf } from "./measure.testing"

describe("a background that is not opaque", () => {
  const image = flat(60, 60, pixelOf("#102030", 254))
  fillBlock(image, 5, 5, 4, 4, pixelOf("#ffffff"))
  fillBlock(image, 40, 40, 3, 3, pixelOf("#ff0000"))
  const measures = measurePixels(image, { minContrast: 4.5 })

  test("leaves every ratio out", () => {
    expect(measures.foreground.contrast).toBeNull()
    expect(measures.regions.map((region) => region.contrast)).toEqual([null, null])
  })

  test("gives one entry of not_run that counts the foreground and the regions", () => {
    expect(measures.not_run).toEqual([{ measure: "contrast", reason: "not_opaque", count: 3 }])
  })

  test("gives no answer to the minimum contrast, and still gives the colors", () => {
    expect("contrast_holds" in measures.foreground).toBe(false)
    expect(measures.foreground.color).toEqual({ hex: "#ffffff", alpha: 255, pixels: 16 })
    expect(measures.background).toEqual({ hex: "#102030", alpha: 254, pixels: 3575, share: 0.993056 })
  })
})

describe("a region whose color is not opaque", () => {
  const image = flat(60, 60, pixelOf("#102030"))
  fillBlock(image, 5, 5, 6, 6, pixelOf("#ffffff"))
  fillBlock(image, 40, 40, 3, 3, pixelOf("#ffffff", 128))
  const measures = measurePixels(image, { minContrast: 4.5 })

  test("has no ratio while the other parts have theirs", () => {
    expect(measures.regions.map((region) => region.pixels)).toEqual([36, 9])
    expect(measures.regions[0]!.contrast).toBe(16.5183)
    expect(measures.regions[1]!.contrast).toBeNull()
    expect(measures.foreground.contrast).toBe(16.5183)
  })

  test("counts only the ratio it did not give", () => {
    expect(measures.not_run).toEqual([{ measure: "contrast", reason: "not_opaque", count: 1 }])
  })

  test("answers the minimum contrast only where there is a ratio", () => {
    expect(measures.regions[0]!.contrast_holds).toBe(true)
    expect("contrast_holds" in measures.regions[1]!).toBe(false)
  })
})

describe("an image whose ratios are all given", () => {
  test("has an empty not_run", () => {
    expect(measurePixels(flat(5, 5, pixelOf("#000000", 0))).not_run).toEqual([])
  })
})
