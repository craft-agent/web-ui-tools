import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { realpath, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { withScratch } from "./scratch"

const PREFIX = "scratch-test-"
const PRIVATE_MODE = 0o700

describe("withScratch", () => {
  test("gives the work the real path of a directory under the temporary directory", async () => {
    const dir = await withScratch(PREFIX, async (made) => made)
    expect(dirname(dir)).toBe(await realpath(tmpdir()))
    expect(basename(dir).startsWith(PREFIX)).toBe(true)
  })

  test("the directory exists while the work runs, private to its owner", async () => {
    await withScratch(PREFIX, async (dir) => {
      const info = await stat(dir)
      expect(info.isDirectory()).toBe(true)
      expect(info.mode & 0o777).toBe(PRIVATE_MODE)
    })
  })

  test("returns what the work returned, and removes the directory with its files", async () => {
    let seen = ""
    const result = await withScratch(PREFIX, async (dir) => {
      seen = dir
      await writeFile(join(dir, "file.txt"), "kept until the work ends")
      return 42
    })
    expect(result).toBe(42)
    expect(existsSync(seen)).toBe(false)
  })

  test("removes the directory when the work throws, and throws the same error", async () => {
    let seen = ""
    const failure = new Error("work failed")
    const error = await withScratch(PREFIX, async (dir) => {
      seen = dir
      await writeFile(join(dir, "file.txt"), "x")
      throw failure
    }).catch((e: unknown) => e)
    expect(error).toBe(failure)
    expect(existsSync(seen)).toBe(false)
  })

  test("removes the directory when the work is aborted", async () => {
    const controller = new AbortController()
    let seen = ""
    const pending = withScratch(PREFIX, async (dir) => {
      seen = dir
      await new Promise((_, reject) =>
        controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }),
      )
    })
    while (seen === "") await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort(new Error("aborted"))
    await pending.catch(() => {})
    expect(existsSync(seen)).toBe(false)
  })
})
