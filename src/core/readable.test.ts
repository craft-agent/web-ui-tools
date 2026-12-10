import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ToolError } from "./errors"
import { IMAGE_DIRS_OPTION, requireReadableDir } from "./readable"
import type { ToolOptions } from "./tool"

let root: string
let ctx: Parameters<typeof requireReadableDir>[1]

/** The path of `name` under the temporary root. */
function at(...name: string[]): string {
  return join(root, ...name)
}

/** The error `requireReadableDir` throws for `dir`, or a failure of the test when it throws none. */
async function refusal(dir: string, context = ctx): Promise<ToolError> {
  try {
    await requireReadableDir(dir, context)
  } catch (error) {
    if (error instanceof ToolError) return error
    throw error
  }
  throw new Error("no error")
}

/** The context with `options` replaced. */
function withOptions(options: ToolOptions | undefined): typeof ctx {
  return { ...ctx, options }
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "readable-")))
  for (const name of ["cwd/sub", "out/sub", "extra/sub", "state/sub", "own/sub", "elsewhere/sub"]) {
    mkdirSync(at(name), { recursive: true })
  }
  ctx = {
    cwd: at("cwd"),
    outputDir: at("out"),
    stateDir: at("state"),
    ownDir: at("own"),
    options: { [IMAGE_DIRS_OPTION]: [at("extra")] },
  }
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe("a directory inside a root", () => {
  test.each([
    ["inside the working directory", "cwd/sub"],
    ["the working directory itself", "cwd"],
    ["inside the output directory", "out/sub"],
    ["inside an image_dirs directory", "extra/sub"],
  ])("%s gives its real path", async (_name, path) => {
    expect(await requireReadableDir(at(path), ctx)).toBe(at(path))
  })

  test("a link outside that leads inside a root is allowed and gives the real path", async () => {
    symlinkSync(at("cwd", "sub"), at("elsewhere", "to-sub"))
    expect(await requireReadableDir(at("elsewhere", "to-sub"), ctx)).toBe(at("cwd", "sub"))
  })

  test("the working directory alone is enough", async () => {
    expect(await requireReadableDir(at("cwd", "sub"), { cwd: at("cwd") })).toBe(at("cwd", "sub"))
  })
})

describe("a directory outside the roots", () => {
  test("is forbidden, naming the setting", async () => {
    const error = await refusal(at("elsewhere", "sub"))
    expect(error.code).toBe("forbidden")
    expect(error.details).toEqual({ setting: IMAGE_DIRS_OPTION })
  })

  test("is refused the same whether or not it exists", async () => {
    const present = await refusal(at("elsewhere", "sub"))
    const missing = await refusal(at("elsewhere", "missing", "deeper"))
    expect(missing.code).toBe("forbidden")
    expect(missing.message).toBe(present.message)
    expect(present.message).not.toContain(root)
  })

  test("a link inside the working directory that leads outside is forbidden", async () => {
    symlinkSync(at("elsewhere"), at("cwd", "away"))
    expect((await refusal(at("cwd", "away", "sub"))).code).toBe("forbidden")
  })

  test("a link loop is forbidden", async () => {
    symlinkSync(at("cwd", "b"), at("cwd", "a"))
    symlinkSync(at("cwd", "a"), at("cwd", "b"))
    expect((await refusal(at("cwd", "a", "x"))).code).toBe("forbidden")
  })
})

describe("the directories the tools keep their files in", () => {
  const kept = "The directory is one the tools keep their own files in, or inside one. Name another directory."

  test.each([
    ["the state directory", "state"],
    ["inside the state directory", "state/sub"],
    ["the install directory", "own"],
    ["inside the install directory", "own/sub"],
  ])("%s is forbidden even when image_dirs holds it", async (_name, path) => {
    const context = { ...ctx, options: { [IMAGE_DIRS_OPTION]: [at("state"), at("own")] } }
    const error = await refusal(at(path), context)
    expect(error.code).toBe("forbidden")
    expect(error.message).toBe(kept)
    expect(error.details).toEqual({ setting: IMAGE_DIRS_OPTION })
  })

  test("a working directory that holds them lets nothing of theirs in", async () => {
    const error = await refusal(at("own", "sub"), { ...ctx, cwd: root })
    expect(error.message).toBe(kept)
  })

  test("a working directory that is the install directory is no root", async () => {
    const context = { ...ctx, cwd: at("own"), options: undefined, outputDir: undefined }
    expect((await refusal(at("own", "sub"), context)).message).toBe(kept)
    expect((await refusal(at("elsewhere", "sub"), context)).code).toBe("forbidden")
  })
})

describe("the image_dirs option", () => {
  test.each([
    ["absent", () => undefined],
    ["not an array", () => ({ [IMAGE_DIRS_OPTION]: at("elsewhere") })],
    ["a relative entry", () => ({ [IMAGE_DIRS_OPTION]: ["elsewhere"] })],
    ["an entry that does not exist", () => ({ [IMAGE_DIRS_OPTION]: [at("nowhere")] })],
  ])("%s lets nothing in", async (_name, options) => {
    const context = withOptions(options())
    expect((await refusal(at("elsewhere", "sub"), context)).code).toBe("forbidden")
    expect(await requireReadableDir(at("cwd", "sub"), context)).toBe(at("cwd", "sub"))
  })

  test("a missing entry still holds a directory that would lie inside it", async () => {
    const context = withOptions({ [IMAGE_DIRS_OPTION]: [at("nowhere")] })
    expect((await refusal(at("nowhere", "sub"), context)).code).toBe("not_found")
  })
})

describe("a directory the rule lets in", () => {
  test("that is missing is not_found", async () => {
    const error = await refusal(at("cwd", "missing"))
    expect(error.code).toBe("not_found")
    expect(error.message).toBe("The directory does not exist.")
  })

  test("that is a plain file is invalid_argument", async () => {
    writeFileSync(at("cwd", "file.txt"), "x")
    const error = await refusal(at("cwd", "file.txt"))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe("The path is not a directory.")
  })

  test("a relative path is internal_error", async () => {
    expect((await refusal("cwd/sub")).code).toBe("internal_error")
  })
})
