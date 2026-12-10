import { describe, expect, test } from "bun:test"
import { bmpOf, icoOf, kindOrFault, littleEndian } from "./image.testing"
import { readImageKind } from "./kind"
import { ascii } from "./kind/bytes"

/** A GIF whose logical screen is `width` by `height`, under the signature `signature`. */
function gifOf(width: number, height: number, signature = "GIF89a"): Uint8Array {
  return Uint8Array.of(...ascii(signature), ...littleEndian(width, 2), ...littleEndian(height, 2), 0, 0, 0)
}

describe("a GIF", () => {
  test.each(["GIF87a", "GIF89a"])("under the signature %s gives its size", (signature) => {
    expect(readImageKind(gifOf(300, 200, signature))).toEqual({ type: "gif", width: 300, height: 200 })
  })

  test("a width of 0 is damaged", () => {
    expect(kindOrFault(gifOf(0, 7))).toBe("damaged")
  })

  test("a height of 0 is damaged", () => {
    expect(kindOrFault(gifOf(7, 0))).toBe("damaged")
  })

  test("a file that ends inside the sizes is damaged", () => {
    expect(kindOrFault(gifOf(7, 7).subarray(0, 9))).toBe("damaged")
  })

  test("another version is no image", () => {
    expect(kindOrFault(gifOf(7, 7, "GIF90a"))).toBe("not_image")
  })
})

describe("a BMP", () => {
  test("a 12-byte header gives its 16-bit sides", () => {
    expect(readImageKind(bmpOf(12, 13, 7))).toEqual({ type: "bmp", width: 13, height: 7 })
  })

  test.each([16, 40, 108, 124])("a header of %p bytes gives its 32-bit sides", (size) => {
    expect(readImageKind(bmpOf(size, 70_000, 9))).toEqual({ type: "bmp", width: 70_000, height: 9 })
  })

  test("a top-down image's negative height is given as its absolute value", () => {
    expect(readImageKind(bmpOf(40, 13, -7))).toEqual({ type: "bmp", width: 13, height: 7 })
  })

  test("a header size that is none a BMP has is damaged", () => {
    expect(kindOrFault(bmpOf(14, 13, 7))).toBe("damaged")
  })

  test("a width under 1 is damaged", () => {
    expect(kindOrFault(bmpOf(40, 0, 7))).toBe("damaged")
    expect(kindOrFault(bmpOf(40, -3, 7))).toBe("damaged")
  })

  test("a height of 0 is damaged", () => {
    expect(kindOrFault(bmpOf(40, 13, 0))).toBe("damaged")
  })

  test("a file that ends before the header's size is damaged", () => {
    expect(kindOrFault(bmpOf(40, 13, 7).subarray(0, 16))).toBe("damaged")
  })

  test("a file that ends inside the sides is damaged", () => {
    expect(kindOrFault(bmpOf(40, 13, 7).subarray(0, 25))).toBe("damaged")
    expect(kindOrFault(bmpOf(12, 13, 7).subarray(0, 21))).toBe("damaged")
  })

  test("the two letters alone are damaged", () => {
    expect(kindOrFault(ascii("BM"))).toBe("damaged")
  })
})

describe("an ICO", () => {
  test("one image gives its size and a count of 1", () => {
    expect(readImageKind(icoOf([{ width: 32, height: 32 }]))).toEqual({ type: "ico", width: 32, height: 32, images: 1 })
  })

  test("a side of 0 stands for 256", () => {
    expect(readImageKind(icoOf([{ width: 0, height: 0 }]))).toEqual({ type: "ico", width: 256, height: 256, images: 1 })
  })

  test("the size is that of the largest by area, whatever the order", () => {
    const bytes = icoOf([
      { width: 16, height: 16 },
      { width: 48, height: 48 },
      { width: 32, height: 32 },
    ])
    expect(readImageKind(bytes)).toEqual({ type: "ico", width: 48, height: 48, images: 3 })
  })

  test("two entries of the same area give the first", () => {
    const bytes = icoOf([
      { width: 16, height: 32 },
      { width: 32, height: 16 },
    ])
    expect(readImageKind(bytes)).toEqual({ type: "ico", width: 16, height: 32, images: 2 })
  })

  test("a count of 0 is no image", () => {
    expect(kindOrFault(icoOf([], { fileLength: 30 }))).toBe("not_image")
  })

  test("a count whose directory reaches past the file is no image", () => {
    expect(kindOrFault(icoOf([{ width: 32, height: 32 }], { count: 3 }))).toBe("not_image")
  })

  test("a reserved byte that is not 0 is no image", () => {
    expect(kindOrFault(icoOf([{ width: 32, height: 32, reserved: 1 }]))).toBe("not_image")
  })

  test("an image of no bytes is no image", () => {
    expect(kindOrFault(icoOf([{ width: 32, height: 32, size: 0 }], { fileLength: 40 }))).toBe("not_image")
  })

  test("an image that reaches past the file is no image", () => {
    expect(kindOrFault(icoOf([{ width: 32, height: 32, size: 100 }], { fileLength: 30 }))).toBe("not_image")
  })

  test("an image that starts inside the directory is no image", () => {
    expect(kindOrFault(icoOf([{ width: 32, height: 32, position: 10 }], { fileLength: 40 }))).toBe("not_image")
  })

  test("a file that ends before the count is no image", () => {
    expect(kindOrFault(Uint8Array.of(0, 0, 1, 0, 1))).toBe("not_image")
  })
})

describe("bytes that are no image", () => {
  test.each([
    ["an empty file", new Uint8Array(0)],
    ["text", ascii("this is not an image\n")],
    ["a PDF", ascii("%PDF-1.7\n")],
    ["an SVG document", ascii('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ["a TIFF", Uint8Array.of(0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0)],
    ["a cursor file", Uint8Array.of(0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)],
    ["one byte", Uint8Array.of(0xff)],
    ["a RIFF file of another form", Uint8Array.of(...ascii("RIFF"), 4, 0, 0, 0, ...ascii("WAVE"))],
  ])("%s is not_image", (_name, bytes) => {
    expect(kindOrFault(bytes)).toBe("not_image")
  })
})
