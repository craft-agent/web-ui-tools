import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { toolError } from "../page/load.testing"
import { SIGNATURE, encodeChunk, joinBytes } from "../png/chunks"
import { MAX_IMAGE_PIXELS } from "../png/limit"
import { END, headerChunk } from "../png/png.built.testing"
import { acceptanceImage } from "./measure.testing"
import { callImage, IMAGE_NAME, pngOf, readArgs, readImage, readSetup, writePng } from "./read.testing"

afterEach(removeTempDirs)

/** What a call's arguments may not be, with the patch that makes each so. */
const REFUSED_ARGUMENTS: [string, Record<string, unknown>][] = [
  ["a tolerance of 256", { tolerance: 256 }],
  ["a tolerance of -1", { tolerance: -1 }],
  ["a tolerance that is not whole", { tolerance: 1.5 }],
  ["a gap of 0", { gap: 0 }],
  ["a gap of 257", { gap: 257 }],
  ["a gap that is not whole", { gap: 2.5 }],
  ["a minimum contrast of 0.5", { min_contrast: 0.5 }],
  ["a minimum contrast of 22", { min_contrast: 22 }],
  ["a center tolerance of -1", { center_tolerance: -1 }],
  ["a center tolerance of 65,536", { center_tolerance: 65_536 }],
  ["an unknown key", { output_dir: "/tmp" }],
  ["an empty path", { path: "" }],
  ["a path of 4,097 characters", { path: "a".repeat(4_097) }],
  ["an unknown method", { method: "text" }],
]

describe("the arguments of a call", () => {
  test.each(REFUSED_ARGUMENTS)("%s is refused as invalid_argument", async (_name, patch) => {
    const { ctx } = await readSetup()
    await writePng(ctx.cwd, IMAGE_NAME, acceptanceImage())
    const error = await toolError(callImage(ctx, { ...readArgs(), ...patch }))
    expect(error.code).toBe("invalid_argument")
  })

  test("a missing path is refused as invalid_argument", async () => {
    const { ctx } = await readSetup()
    expect((await toolError(callImage(ctx, { method: "measure" }))).code).toBe("invalid_argument")
  })

  test("a missing method is refused as invalid_argument", async () => {
    const { ctx } = await readSetup()
    expect((await toolError(callImage(ctx, { path: IMAGE_NAME }))).code).toBe("invalid_argument")
  })

  test("the bounds themselves are accepted", async () => {
    const { ctx } = await readSetup()
    await writePng(ctx.cwd, IMAGE_NAME, acceptanceImage())
    for (const patch of [
      { tolerance: 0 },
      { tolerance: 255 },
      { gap: 1 },
      { gap: 256 },
      { min_contrast: 1 },
      { min_contrast: 21 },
      { center_tolerance: 0 },
      { center_tolerance: 65_535 },
    ]) {
      expect((await readImage(ctx, patch)).type).toBe("png")
    }
  })
})

describe("a file that is no readable image", () => {
  test("a text file is invalid_argument, and its text and path are in no message", async () => {
    const { cwd, ctx } = await readSetup()
    await writeFile(join(cwd, "secret-name.png"), "my private words\n")
    const error = await toolError(readImage(ctx, { path: "secret-name.png" }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).not.toContain("private")
    expect(error.message).not.toContain("secret-name")
    expect(error.message).not.toContain(cwd)
  })

  test("a link to a PNG is invalid_argument, and is never followed", async () => {
    const { cwd, ctx } = await readSetup()
    const real = await writePng(cwd, "real.png", acceptanceImage())
    await symlink(real, join(cwd, "link.png"))
    const error = await toolError(readImage(ctx, { path: "link.png" }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("never read through a link")
  })

  test("a directory is invalid_argument", async () => {
    const { cwd, ctx } = await readSetup()
    await mkdir(join(cwd, "folder.png"))
    expect((await toolError(readImage(ctx, { path: "folder.png" }))).code).toBe("invalid_argument")
  })

  test("a missing file is not_found, and its name is in no message", async () => {
    const { ctx } = await readSetup()
    const error = await toolError(readImage(ctx, { path: "missing-name.png" }))
    expect(error.code).toBe("not_found")
    expect(error.message).not.toContain("missing-name")
  })

  test("a PNG cut short is invalid_argument, with the reader's sentence and no path", async () => {
    const { cwd, ctx } = await readSetup()
    const whole = await pngOf(acceptanceImage())
    await writeFile(join(cwd, "cut-name.png"), whole.subarray(0, whole.length - 20))
    const error = await toolError(readImage(ctx, { path: "cut-name.png" }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("cannot be read as one")
    expect(error.message).not.toContain("cut-name")
    expect(error.message).not.toContain(cwd)
  })
})

describe("a PNG over the limit of pixels", () => {
  test("is invalid_argument with the limit, though its header alone is in the file", async () => {
    const { cwd, ctx } = await readSetup()
    const side = Math.ceil(Math.sqrt(MAX_IMAGE_PIXELS)) + 1
    const header = headerChunk({ width: side, height: side, bitDepth: 8, colorType: 6 })
    await writeFile(
      join(cwd, "huge-name.png"),
      joinBytes([SIGNATURE, header, encodeChunk("IDAT", new Uint8Array(0)), END]),
    )
    const error = await toolError(readImage(ctx, { path: "huge-name.png" }))
    expect(error.code).toBe("invalid_argument")
    expect(error.details).toEqual({ limit_pixels: MAX_IMAGE_PIXELS })
    expect(error.message).toContain("48 megapixels")
    expect(error.message).not.toContain("huge-name")
  })
})

describe("a path a call may not read", () => {
  test("is forbidden, with the same message whether or not the file is there", async () => {
    const { ctx } = await readSetup()
    const elsewhere = await tempDir()
    const present = await writePng(elsewhere, "present-name.png", acceptanceImage())
    const missing = join(elsewhere, "absent-name.png")
    const first = await toolError(readImage(ctx, { path: present }))
    const second = await toolError(readImage(ctx, { path: missing }))
    expect(first.code).toBe("forbidden")
    expect(second.code).toBe("forbidden")
    expect(second.message).toBe(first.message)
    expect(first.message).not.toContain("present-name")
    expect(first.message).not.toContain(elsewhere)
  })

  test("is forbidden when it climbs out of the working directory", async () => {
    const { ctx } = await readSetup()
    expect((await toolError(readImage(ctx, { path: "../other/image.png" }))).code).toBe("forbidden")
  })

  test("is forbidden inside the directory the tools keep their own files in", async () => {
    const { ctx, stateDir } = await readSetup()
    const path = await writePng(stateDir, IMAGE_NAME, acceptanceImage())
    expect((await toolError(readImage(ctx, { path }))).code).toBe("forbidden")
  })
})
