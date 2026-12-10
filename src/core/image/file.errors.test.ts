import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, symlinkSync, truncateSync, writeFileSync } from "node:fs"
import { ToolError } from "../errors"
import { SIGNATURE } from "../png/chunks"
import { MAX_IMAGE_BYTES, readImageFile } from "./file"
import { fixtureBytes, makeWorld, type World } from "./file.testing"

let world: World

/** The error `readImageFile` throws for `path`, or a failure of the test when it throws none. */
async function refusal(path: string): Promise<ToolError> {
  try {
    await readImageFile(path, world.ctx)
  } catch (error) {
    if (error instanceof ToolError) return error
    throw error
  }
  throw new Error("no error")
}

beforeEach(() => {
  world = makeWorld()
})

afterEach(() => world.dispose())

describe("a path a call may not read", () => {
  test("is forbidden, with the same message and details whether or not a file is there", async () => {
    writeFileSync(world.at("elsewhere", "sub", "secret-name.jpg"), fixtureBytes("jpeg-pillow-13x7.jpg"))
    const present = await refusal(world.at("elsewhere", "sub", "secret-name.jpg"))
    const missing = await refusal(world.at("elsewhere", "sub", "other-name.jpg"))
    expect(present.code).toBe("forbidden")
    expect(missing.code).toBe("forbidden")
    expect(missing.message).toBe(present.message)
    expect(missing.details).toEqual(present.details)
  })

  test("is refused in words that hold nothing of the path", async () => {
    const error = await refusal(world.at("elsewhere", "sub", "secret-name.jpg"))
    expect(error.message).not.toContain(world.root)
    expect(error.message).not.toContain("secret-name")
  })

  test("a file inside the state directory is forbidden", async () => {
    writeFileSync(world.at("state", "sub", "a.jpg"), fixtureBytes("jpeg-pillow-13x7.jpg"))
    expect((await refusal(world.at("state", "sub", "a.jpg"))).code).toBe("forbidden")
  })
})

describe("a path that leads to no file", () => {
  test("a missing file in a readable directory is not_found", async () => {
    const error = await refusal(world.at("cwd", "sub", "missing.jpg"))
    expect(error.code).toBe("not_found")
    expect(error.message).not.toContain("missing.jpg")
  })

  test("a missing directory is not_found", async () => {
    expect((await refusal(world.at("cwd", "missing", "a.jpg"))).code).toBe("not_found")
  })

  test("the root, which has no name, is invalid_argument", async () => {
    expect((await refusal("/")).code).toBe("invalid_argument")
  })
})

describe("a path that is no plain file", () => {
  test("a link to a good image is invalid_argument, and a link is never followed", async () => {
    writeFileSync(world.at("cwd", "sub", "real.jpg"), fixtureBytes("jpeg-pillow-13x7.jpg"))
    symlinkSync(world.at("cwd", "sub", "real.jpg"), world.at("cwd", "sub", "link.jpg"))
    const error = await refusal(world.at("cwd", "sub", "link.jpg"))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("never read through a link")
  })

  test("a link to nothing is invalid_argument", async () => {
    symlinkSync(world.at("cwd", "nowhere"), world.at("cwd", "sub", "link.jpg"))
    expect((await refusal(world.at("cwd", "sub", "link.jpg"))).code).toBe("invalid_argument")
  })

  test("a directory is invalid_argument", async () => {
    mkdirSync(world.at("cwd", "sub", "x.png"))
    expect((await refusal(world.at("cwd", "sub", "x.png"))).code).toBe("invalid_argument")
  })
})

describe("a file that is no good image", () => {
  test("one byte over the limit is invalid_argument, naming the limit", async () => {
    const path = world.at("cwd", "sub", "big.png")
    writeFileSync(path, "")
    truncateSync(path, MAX_IMAGE_BYTES + 1)
    const error = await refusal(path)
    expect(error.code).toBe("invalid_argument")
    expect(error.details).toEqual({ limit_bytes: MAX_IMAGE_BYTES })
    expect(error.message).toContain("32 MiB")
  })

  test("a text file is invalid_argument, and its text is in no message", async () => {
    writeFileSync(world.at("cwd", "sub", "note.png"), "my private words\n")
    const error = await refusal(world.at("cwd", "sub", "note.png"))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("PNG, JPEG, GIF, WebP, BMP or ICO")
    expect(error.message).not.toContain("private")
    expect(error.message).not.toContain("note.png")
  })

  test("an empty file is invalid_argument", async () => {
    writeFileSync(world.at("cwd", "sub", "empty.png"), "")
    expect((await refusal(world.at("cwd", "sub", "empty.png"))).code).toBe("invalid_argument")
  })

  test("a file that starts as a PNG and stops is invalid_argument, with the reader's sentence", async () => {
    writeFileSync(world.at("cwd", "sub", "cut.png"), SIGNATURE)
    const error = await refusal(world.at("cwd", "sub", "cut.png"))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("cannot be read as one")
    expect(error.message).toContain("The file ends inside a chunk.")
    expect(error.message).not.toContain(world.root)
  })
})
