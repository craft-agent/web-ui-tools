import { afterEach, describe, expect, test } from "bun:test"
import { readFile, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { removeTempDirs, tempDir } from "../engine/engine.testing"
import { toolError } from "../page/load.testing"
import { placeCopy, placeText } from "./place"
import { namesIn } from "./screenshot.testing"

afterEach(removeTempDirs)

/** A directory to place files in, and a file of its own to copy from. */
async function placeSetup() {
  const dir = await tempDir()
  const source = join(await tempDir(), "source.png")
  await writeFile(source, "first")
  return { dir, source }
}

describe("placing a file", () => {
  test("gives it its name with the content, mode 600, and no temporary name left", async () => {
    const { dir, source } = await placeSetup()
    await placeCopy(dir, "a.png", source)
    await placeText(dir, "a.json", "text")
    expect(await namesIn(dir)).toEqual(["a.json", "a.png"])
    expect(await readFile(join(dir, "a.png"), "utf8")).toBe("first")
    expect(await readFile(join(dir, "a.json"), "utf8")).toBe("text")
    expect((await stat(join(dir, "a.png"))).mode & 0o777).toBe(0o600)
    expect((await stat(join(dir, "a.json"))).mode & 0o777).toBe(0o600)
  })

  test("never overwrites: a name that is taken fails with a message without a path, and the file stays", async () => {
    const { dir, source } = await placeSetup()
    await placeCopy(dir, "a.png", source)
    await writeFile(source, "second")
    const error = await toolError(placeCopy(dir, "a.png", source))
    expect(error.code).toBe("internal_error")
    expect(error.message).not.toContain(dir)
    expect(await readFile(join(dir, "a.png"), "utf8")).toBe("first")
    expect((await toolError(placeText(dir, "a.png", "text"))).code).toBe("internal_error")
    expect(await namesIn(dir)).toEqual(["a.png"])
  })

  test("never writes through a link at the name", async () => {
    const { dir, source } = await placeSetup()
    const outside = join(await tempDir(), "outside.txt")
    await writeFile(outside, "outside")
    await symlink(outside, join(dir, "a.png"))
    await toolError(placeCopy(dir, "a.png", source))
    await toolError(placeText(dir, "a.png", "text"))
    expect(await readFile(outside, "utf8")).toBe("outside")
    expect(await namesIn(dir)).toEqual(["a.png"])
  })
})
