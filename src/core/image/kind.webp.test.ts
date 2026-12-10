import { describe, expect, test } from "bun:test"
import { extendedWebp, kindOrFault, losslessWebp, lossyWebp, webpOf } from "./image.testing"
import { readImageKind } from "./kind"

describe("a WebP", () => {
  test("a lossy frame gives its size", () => {
    expect(readImageKind(lossyWebp(13, 7))).toEqual({ type: "webp", width: 13, height: 7 })
  })

  test("a lossy frame's scale bits are not part of its size", () => {
    expect(readImageKind(lossyWebp(0xc000 | 640, 0x4000 | 480))).toEqual({ type: "webp", width: 640, height: 480 })
  })

  test("a lossless header gives its size", () => {
    expect(readImageKind(losslessWebp(13, 7))).toEqual({ type: "webp", width: 13, height: 7 })
  })

  test("a lossless header of the largest sides gives 16384", () => {
    expect(readImageKind(losslessWebp(16_384, 16_384))).toEqual({ type: "webp", width: 16_384, height: 16_384 })
  })

  test("an extended header gives its canvas", () => {
    expect(readImageKind(extendedWebp(13, 7))).toEqual({ type: "webp", width: 13, height: 7 })
  })

  test("an extended canvas wider than 65535 is given whole", () => {
    expect(readImageKind(extendedWebp(100_000, 70_000))).toEqual({ type: "webp", width: 100_000, height: 70_000 })
  })
})

describe("a WebP that is damaged", () => {
  test("RIFF with another form is not an image", () => {
    const bytes = lossyWebp(13, 7)
    bytes.set([0x57, 0x41, 0x56, 0x45], 8)
    expect(kindOrFault(bytes)).toBe("not_image")
  })

  test("a file that ends before its first chunk's name is damaged", () => {
    expect(kindOrFault(lossyWebp(13, 7).subarray(0, 15))).toBe("damaged")
  })

  test("a first chunk that is none of the three is damaged", () => {
    expect(kindOrFault(webpOf("ALPH", new Array<number>(20).fill(0)))).toBe("damaged")
  })

  test("a lossy frame without its start code is damaged", () => {
    const bytes = lossyWebp(13, 7)
    bytes[24] = 0
    expect(kindOrFault(bytes)).toBe("damaged")
  })

  test("a lossy frame with a width of 0 is damaged", () => {
    expect(kindOrFault(lossyWebp(0, 7))).toBe("damaged")
  })

  test("a lossy frame with a height whose low 14 bits are 0 is damaged", () => {
    expect(kindOrFault(lossyWebp(13, 0x4000))).toBe("damaged")
  })

  test("a lossy frame cut inside its height is damaged", () => {
    expect(kindOrFault(lossyWebp(13, 7).subarray(0, 29))).toBe("damaged")
  })

  test("a lossless header without its signature byte is damaged", () => {
    const bytes = losslessWebp(13, 7)
    bytes[20] = 0
    expect(kindOrFault(bytes)).toBe("damaged")
  })

  test("a lossless header cut inside its sizes is damaged", () => {
    expect(kindOrFault(losslessWebp(13, 7).subarray(0, 24))).toBe("damaged")
  })

  test("an extended header cut inside its canvas is damaged", () => {
    expect(kindOrFault(extendedWebp(13, 7).subarray(0, 29))).toBe("damaged")
  })
})
