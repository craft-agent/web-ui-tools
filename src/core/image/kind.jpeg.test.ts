import { describe, expect, test } from "bun:test"
import { jpegFrame, jpegOf, jpegSegment, kindOrFault } from "./image.testing"
import { readImageKind } from "./kind"

describe("a JPEG", () => {
  test("gives the size of its frame header", () => {
    expect(readImageKind(jpegOf(jpegFrame(0xc0, 300, 200)))).toEqual({ type: "jpeg", width: 300, height: 200 })
  })

  test.each([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])(
    "the frame marker %p gives its size",
    (marker) => {
      expect(readImageKind(jpegOf(jpegFrame(marker, 5, 3)))).toEqual({ type: "jpeg", width: 5, height: 3 })
    },
  )

  test("a frame after several segments gives its size", () => {
    const bytes = jpegOf(
      jpegSegment(0xe0, new Uint8Array(14)),
      jpegSegment(0xdb, new Uint8Array(65)),
      jpegSegment(0xc4, new Uint8Array(20)),
      jpegSegment(0xfe, new Uint8Array(3)),
      jpegFrame(0xc2, 640, 480),
    )
    expect(readImageKind(bytes)).toEqual({ type: "jpeg", width: 640, height: 480 })
  })

  test("fill bytes before a marker are skipped", () => {
    const bytes = jpegOf(Uint8Array.of(0xff, 0xff, 0xff), jpegSegment(0xe0, new Uint8Array(4)), jpegFrame(0xc0, 9, 8))
    expect(readImageKind(bytes)).toEqual({ type: "jpeg", width: 9, height: 8 })
  })

  test("a marker with no length is skipped", () => {
    const bytes = jpegOf(Uint8Array.of(0xff, 0xd3, 0xff, 0x01), jpegFrame(0xc0, 9, 8))
    expect(readImageKind(bytes)).toEqual({ type: "jpeg", width: 9, height: 8 })
  })

  test("a frame header inside a segment's payload is not the frame", () => {
    const thumbnail = jpegFrame(0xc0, 160, 120)
    const bytes = jpegOf(jpegSegment(0xe1, thumbnail), jpegFrame(0xc0, 4000, 3000))
    expect(readImageKind(bytes)).toEqual({ type: "jpeg", width: 4000, height: 3000 })
  })

  test("a side of 65535 is given whole", () => {
    expect(readImageKind(jpegOf(jpegFrame(0xc0, 65_535, 65_535)))).toEqual({
      type: "jpeg",
      width: 65_535,
      height: 65_535,
    })
  })
})

describe("a JPEG that is damaged", () => {
  test("starting the scan before any frame is damaged", () => {
    expect(kindOrFault(jpegOf(jpegSegment(0xda, new Uint8Array(4))))).toBe("damaged")
  })

  test("ending the image before any frame is damaged", () => {
    expect(kindOrFault(jpegOf(jpegSegment(0xe0, new Uint8Array(4)), Uint8Array.of(0xff, 0xd9)))).toBe("damaged")
  })

  test("a segment with a length under 2 is damaged", () => {
    expect(kindOrFault(jpegOf(Uint8Array.of(0xff, 0xe0, 0x00, 0x01, 0, 0)))).toBe("damaged")
  })

  test("a segment's length that runs past the file is damaged", () => {
    expect(kindOrFault(jpegOf(Uint8Array.of(0xff, 0xe0, 0x10, 0x00, 1, 2, 3)))).toBe("damaged")
  })

  test("the bytes ending after the start of image are damaged", () => {
    expect(kindOrFault(Uint8Array.of(0xff, 0xd8, 0xff))).toBe("damaged")
  })

  test("the bytes ending in a segment's length are damaged", () => {
    expect(kindOrFault(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00))).toBe("damaged")
  })

  test("the bytes ending inside a frame header are damaged", () => {
    expect(kindOrFault(jpegOf(jpegFrame(0xc0, 5, 3).subarray(0, 8)))).toBe("damaged")
  })

  test("a frame header too short to hold the size is damaged", () => {
    expect(kindOrFault(jpegOf(jpegSegment(0xc0, Uint8Array.of(8, 0, 5))))).toBe("damaged")
  })

  test("a width of 0 is damaged", () => {
    expect(kindOrFault(jpegOf(jpegFrame(0xc0, 0, 5)))).toBe("damaged")
  })

  test("a height of 0 is damaged", () => {
    expect(kindOrFault(jpegOf(jpegFrame(0xc0, 5, 0)))).toBe("damaged")
  })

  test("a segment that does not start with a marker is damaged", () => {
    expect(kindOrFault(jpegOf(jpegSegment(0xe0, new Uint8Array(2)), Uint8Array.of(0x12, 0x34)))).toBe("damaged")
  })

  test("the markers C4, C8 and CC are no frame", () => {
    for (const marker of [0xc4, 0xc8, 0xcc]) {
      expect(kindOrFault(jpegOf(jpegFrame(marker, 5, 3)))).toBe("damaged")
    }
  })
})
