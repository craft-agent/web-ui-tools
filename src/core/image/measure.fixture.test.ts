import { describe, expect, test } from "bun:test"
import { measurePixels, type Part } from "./measure"
import { fillBlock, flat, pixelOf, setPixel } from "./measure.testing"

/** The unit's acceptance image: 200 by 100 of #0b1f3a, a block of #ffffff 80 by 40 at 60, 30 and one #ff0000 pixel at 5, 7. */
function acceptanceImage() {
  const image = flat(200, 100, pixelOf("#0b1f3a"))
  fillBlock(image, 60, 30, 80, 40, pixelOf("#ffffff"))
  setPixel(image, 5, 7, pixelOf("#ff0000"))
  return image
}

const measures = measurePixels(acceptanceImage())

/** The corner pixel of the background color, which is no foreground. */
const NAVY_CORNER = { hex: "#0b1f3a", alpha: 255, background: true }

describe("the acceptance image", () => {
  test("lists its three colors with their counts and shares", () => {
    expect(measures.colors).toEqual([
      { hex: "#0b1f3a", alpha: 255, pixels: 16_799, share: 0.83995 },
      { hex: "#ffffff", alpha: 255, pixels: 3200, share: 0.16 },
      { hex: "#ff0000", alpha: 255, pixels: 1, share: 0.00005 },
    ])
  })

  test("takes the most common color for its background", () => {
    expect(measures.background).toEqual({ hex: "#0b1f3a", alpha: 255, pixels: 16_799, share: 0.83995 })
  })

  test("counts its pixels, colors, foreground and regions", () => {
    expect(measures.counts).toEqual({ pixels: 20_000, colors: 3, foreground: 3201, regions: 2 })
  })

  test("gives four corners of the background color", () => {
    expect(measures.corners).toEqual({
      top_left: NAVY_CORNER,
      top_right: NAVY_CORNER,
      bottom_left: NAVY_CORNER,
      bottom_right: NAVY_CORNER,
    })
  })

  test("boxes the foreground with its margins and its offset", () => {
    expect(measures.foreground.box).toEqual({ x: 5, y: 7, width: 135, height: 63 })
    expect(measures.foreground.margins).toEqual({ left: 5, top: 7, right: 60, bottom: 30 })
    expect(measures.foreground.offset).toEqual({ x: -27.5, y: -11.5 })
  })

  test("gives the foreground its most common color and its contrast", () => {
    expect(measures.foreground.pixels).toBe(3201)
    expect(measures.foreground.share).toBe(0.16005)
    expect(measures.foreground.color).toEqual({ hex: "#ffffff", alpha: 255, pixels: 3200 })
    expect(measures.foreground.contrast).toBe(16.5182)
  })

  test("lists the block as the first region", () => {
    const block: Part = measures.regions[0]!
    expect(block.pixels).toBe(3200)
    expect(block.share).toBe(0.16)
    expect(block.box).toEqual({ x: 60, y: 30, width: 80, height: 40 })
    expect(block.margins).toEqual({ left: 60, top: 30, right: 60, bottom: 30 })
    expect(block.offset).toEqual({ x: 0, y: 0 })
    expect(block.color).toEqual({ hex: "#ffffff", alpha: 255, pixels: 3200 })
    expect(block.contrast).toBe(16.5182)
  })

  test("lists the stray pixel as the second region", () => {
    const stray: Part = measures.regions[1]!
    expect(stray.pixels).toBe(1)
    expect(stray.box).toEqual({ x: 5, y: 7, width: 1, height: 1 })
    expect(stray.color).toEqual({ hex: "#ff0000", alpha: 255, pixels: 1 })
    expect(stray.contrast).toBe(4.13113)
  })

  test("lists two regions and no more", () => {
    expect(measures.regions).toHaveLength(2)
  })

  test("gives an alpha that is opaque everywhere", () => {
    expect(measures.alpha).toEqual({ min: 255, max: 255, not_opaque: 0 })
  })

  test("runs every ratio and cuts nothing", () => {
    expect(measures.not_run).toEqual([])
    expect("cut" in measures).toBe(false)
  })

  test("states how it measured", () => {
    expect(measures.sampling).toEqual({ pixels: "all", tolerance: 0, gap: 16 })
  })
})
