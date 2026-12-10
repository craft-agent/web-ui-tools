import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, symlinkSync, truncateSync, writeFileSync } from "node:fs"
import { MAX_IMAGE_BYTES, readPlainFile } from "./file"
import { makeWorld, type World } from "./file.testing"

let world: World

beforeEach(() => {
  world = makeWorld()
})

afterEach(() => world.dispose())

describe("readPlainFile", () => {
  test("gives the bytes of a plain file", async () => {
    writeFileSync(world.at("cwd", "a.bin"), Uint8Array.of(1, 2, 3))
    expect(await readPlainFile(world.at("cwd"), "a.bin")).toEqual(Uint8Array.of(1, 2, 3))
  })

  test("gives no bytes for an empty file", async () => {
    writeFileSync(world.at("cwd", "empty.bin"), "")
    expect(await readPlainFile(world.at("cwd"), "empty.bin")).toEqual(new Uint8Array(0))
  })

  test("a name that is not there is missing", async () => {
    expect(await readPlainFile(world.at("cwd"), "nowhere")).toBe("missing")
  })

  test("a directory that is not there makes its file missing", async () => {
    expect(await readPlainFile(world.at("cwd", "nowhere"), "a.bin")).toBe("missing")
  })

  test.skipIf(process.getuid?.() === 0)("a file with no read permission is unreadable", async () => {
    writeFileSync(world.at("cwd", "closed.bin"), "x")
    chmodSync(world.at("cwd", "closed.bin"), 0o000)
    expect(await readPlainFile(world.at("cwd"), "closed.bin")).toBe("unreadable")
  })

  test("a link is not_a_file, whatever it leads to", async () => {
    writeFileSync(world.at("cwd", "real.bin"), "x")
    symlinkSync(world.at("cwd", "real.bin"), world.at("cwd", "to-file"))
    symlinkSync(world.at("cwd", "nowhere"), world.at("cwd", "to-nothing"))
    expect(await readPlainFile(world.at("cwd"), "to-file")).toBe("not_a_file")
    expect(await readPlainFile(world.at("cwd"), "to-nothing")).toBe("not_a_file")
  })

  test("a directory is not_a_file", async () => {
    mkdirSync(world.at("cwd", "dir"))
    expect(await readPlainFile(world.at("cwd"), "dir")).toBe("not_a_file")
  })

  test("a file one byte over the limit is too_large, without reading it", async () => {
    writeFileSync(world.at("cwd", "big.bin"), "")
    truncateSync(world.at("cwd", "big.bin"), MAX_IMAGE_BYTES + 1)
    const started = performance.now()
    expect(await readPlainFile(world.at("cwd"), "big.bin")).toBe("too_large")
    expect(performance.now() - started).toBeLessThan(500)
  })

  test("a file of exactly the limit is read", async () => {
    writeFileSync(world.at("cwd", "edge.bin"), "")
    truncateSync(world.at("cwd", "edge.bin"), MAX_IMAGE_BYTES)
    const bytes = await readPlainFile(world.at("cwd"), "edge.bin")
    expect(typeof bytes === "string" ? bytes : bytes.length).toBe(MAX_IMAGE_BYTES)
  })
})
