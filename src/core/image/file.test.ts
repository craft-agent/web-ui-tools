import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { symlinkSync, writeFileSync } from "node:fs"
import { readImageFile } from "./file"
import { fixtureBytes, makeWorld, type World } from "./file.testing"

const JPEG = "jpeg-pillow-13x7.jpg"

let world: World

beforeEach(() => {
  world = makeWorld()
  writeFileSync(world.at("cwd", "sub", "a.jpg"), fixtureBytes(JPEG))
})

afterEach(() => world.dispose())

describe("an image file a call may read", () => {
  test("is read by an absolute path", async () => {
    const file = await readImageFile(world.at("cwd", "sub", "a.jpg"), world.ctx)
    expect(file.path).toBe(world.at("cwd", "sub", "a.jpg"))
    expect(file.bytes).toEqual(fixtureBytes(JPEG))
  })

  test("is read by a path relative to the working directory", async () => {
    const file = await readImageFile("sub/a.jpg", world.ctx)
    expect(file.path).toBe(world.at("cwd", "sub", "a.jpg"))
  })

  test("gives the kind its header states", async () => {
    const file = await readImageFile("sub/a.jpg", world.ctx)
    expect(file.kind).toEqual({ type: "jpeg", width: 13, height: 7 })
  })

  test("a path through a linked directory gives the real path", async () => {
    symlinkSync(world.at("cwd", "sub"), world.at("cwd", "link"))
    const file = await readImageFile("link/a.jpg", world.ctx)
    expect(file.path).toBe(world.at("cwd", "sub", "a.jpg"))
  })

  test("a path with dots in it is read as the file it leads to", async () => {
    const file = await readImageFile("sub/../sub/./a.jpg", world.ctx)
    expect(file.path).toBe(world.at("cwd", "sub", "a.jpg"))
  })

  test("in the output directory is read", async () => {
    writeFileSync(world.at("out", "sub", "b.jpg"), fixtureBytes(JPEG))
    expect((await readImageFile(world.at("out", "sub", "b.jpg"), world.ctx)).kind.type).toBe("jpeg")
  })

  test("in a directory the image_dirs setting adds is read", async () => {
    writeFileSync(world.at("extra", "sub", "c.jpg"), fixtureBytes(JPEG))
    expect((await readImageFile(world.at("extra", "sub", "c.jpg"), world.ctx)).kind.type).toBe("jpeg")
  })

  test("a name that holds no image extension is read by its bytes", async () => {
    writeFileSync(world.at("cwd", "sub", "no-extension"), fixtureBytes(JPEG))
    expect((await readImageFile("sub/no-extension", world.ctx)).kind.type).toBe("jpeg")
  })
})
