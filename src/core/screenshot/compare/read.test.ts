import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SIGNATURE, encodeChunk, joinBytes } from "../../png/chunks"
import { MAX_IMAGE_PIXELS } from "../../png/limit"
import { flatImage, imageOf, pngBytesOf } from "./compare.testing"
import { MAX_IMAGE_BYTES, readScreenshot } from "./read"

let root: string

/** The IHDR data of an 8-bit RGBA image of `width` by `height`. */
function headerOf(width: number, height: number): Uint8Array {
  const data = new Uint8Array(13)
  const view = new DataView(data.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  data.set([8, 6, 0, 0, 0], 8)
  return data
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "read-")))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe("a file that is a PNG", () => {
  test("gives its pixels", async () => {
    const image = imageOf(3, 2, (x, y) => [x * 10, y * 20, 7, 255 - x])
    writeFileSync(join(root, "a.png"), await pngBytesOf(image))
    const result = await readScreenshot(root, "a.png")
    expect("image" in result && result.image.header).toEqual(image.header)
    expect("image" in result && Array.from(result.image.rgba)).toEqual(Array.from(image.rgba))
  })
})

describe("an entry that is no plain file", () => {
  test("a link to a good file is not_a_file", async () => {
    writeFileSync(join(root, "real.png"), await pngBytesOf(flatImage(1, 1, [1, 2, 3, 4])))
    symlinkSync(join(root, "real.png"), join(root, "link.png"))
    expect(await readScreenshot(root, "link.png")).toEqual({ failure: "not_a_file" })
  })

  test("a link to nothing is not_a_file", async () => {
    symlinkSync(join(root, "nowhere"), join(root, "link.png"))
    expect(await readScreenshot(root, "link.png")).toEqual({ failure: "not_a_file" })
  })

  test("a directory named x.png is not_a_file", async () => {
    mkdirSync(join(root, "x.png"))
    expect(await readScreenshot(root, "x.png")).toEqual({ failure: "not_a_file" })
  })
})

describe("a file that cannot be read", () => {
  test("a name that is not there is unreadable", async () => {
    expect(await readScreenshot(root, "missing.png")).toEqual({ failure: "unreadable" })
  })

  test.skipIf(process.getuid?.() === 0)("a file with no read permission is unreadable", async () => {
    writeFileSync(join(root, "closed.png"), await pngBytesOf(flatImage(1, 1, [1, 2, 3, 4])))
    chmodSync(join(root, "closed.png"), 0o000)
    expect(await readScreenshot(root, "closed.png")).toEqual({ failure: "unreadable" })
  })
})

describe("a file over the limits", () => {
  test("one byte over MAX_IMAGE_BYTES is too_large, without reading it", async () => {
    const path = join(root, "big.png")
    writeFileSync(path, "")
    truncateSync(path, MAX_IMAGE_BYTES + 1)
    const started = performance.now()
    expect(await readScreenshot(root, "big.png")).toEqual({ failure: "too_large" })
    expect(performance.now() - started).toBeLessThan(500)
  })

  test("a header that claims more than the pixel limit is too_large", async () => {
    const side = Math.ceil(Math.sqrt(MAX_IMAGE_PIXELS)) + 1
    const bytes = joinBytes([
      SIGNATURE,
      encodeChunk("IHDR", headerOf(side, side)),
      encodeChunk("IEND", new Uint8Array(0)),
    ])
    writeFileSync(join(root, "huge.png"), bytes)
    expect(await readScreenshot(root, "huge.png")).toEqual({ failure: "too_large" })
  })
})

describe("bytes that are no good PNG", () => {
  test("text is not_png", async () => {
    writeFileSync(join(root, "text.png"), "this is not an image\n")
    expect(await readScreenshot(root, "text.png")).toEqual({ failure: "not_png" })
  })

  test("an empty file is not_png", async () => {
    writeFileSync(join(root, "empty.png"), "")
    expect(await readScreenshot(root, "empty.png")).toEqual({ failure: "not_png" })
  })

  test("a PNG cut short is damaged", async () => {
    const bytes = await pngBytesOf(flatImage(8, 8, [9, 9, 9, 255]))
    writeFileSync(join(root, "cut.png"), bytes.subarray(0, Math.floor(bytes.length / 2)))
    expect(await readScreenshot(root, "cut.png")).toEqual({ failure: "damaged" })
  })
})
