import { afterEach, describe, expect, mock, spyOn, test } from "bun:test"
import * as fs from "node:fs/promises"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { removeTempDirs, tempDir } from "../../engine/engine.testing"
import { pathExists, toolError } from "../../page/load.testing"
import { invoke } from "../../tool"
import { screenshotCompare } from "../compare"
import { compareArgs, compareSetup, writeBoth, type CompareSetup } from "./call.testing"
import { MAX_NAMES } from "./names"

afterEach(async () => {
  mock.restore()
  await removeTempDirs()
})

/** The message for an output directory the tools keep their own files in. */
const FORBIDDEN_OUTPUT =
  "The output_dir setting names a directory the tools keep their own files in, one inside it, or one that holds it; set it to another directory."

/** Calls the gate as the entry points do, and says what it refused with. */
async function gateOf(setup: CompareSetup, args = compareArgs(), outputDir: string | null = setup.outputDir) {
  const { outputDir: _, ...rest } = setup.ctx
  const ctx = outputDir === null ? rest : { ...rest, outputDir }
  return toolError(Promise.resolve().then(() => screenshotCompare.gate!(args, ctx)))
}

describe("the gate refuses the output directory the context gives", () => {
  test("one the context does not have, or has as a relative path, is internal_error, before any directory is looked at", async () => {
    const setup = await compareSetup()
    const args = compareArgs({ baseline_dir: "nowhere" })
    expect((await gateOf(setup, args, null)).code).toBe("internal_error")
    expect((await gateOf(setup, args, "out")).code).toBe("internal_error")
  })
})

describe("the gate refuses a directory a call may not read", () => {
  test("one outside the working directory, the output directory and image_dirs is forbidden, whether or not it exists", async () => {
    const setup = await compareSetup()
    const outside = await tempDir()
    const errors = [
      await gateOf(setup, compareArgs({ baseline_dir: outside })),
      await gateOf(setup, compareArgs({ baseline_dir: join(outside, "missing") })),
    ]
    for (const error of errors) {
      expect(error.code).toBe("forbidden")
      expect(error.details).toEqual({ setting: "image_dirs" })
    }
    expect(errors[1]!.message).toBe(errors[0]!.message)
    expect(errors[0]!.message).not.toContain(outside)
  })

  test("one inside image_dirs is allowed", async () => {
    const outside = await tempDir()
    const setup = await compareSetup({ image_dirs: [outside] })
    await screenshotCompare.gate!(compareArgs({ baseline_dir: outside }), setup.ctx)
  })

  test("a missing one is not_found and a file is invalid_argument", async () => {
    const setup = await compareSetup()
    expect((await gateOf(setup, compareArgs({ current_dir: "missing" }))).code).toBe("not_found")
    await writeFile(join(setup.cwd, "file"), "")
    expect((await gateOf(setup, compareArgs({ current_dir: "file" }))).code).toBe("invalid_argument")
  })

  test("the state directory and the install directory are forbidden, even where image_dirs holds them", async () => {
    const setup = await compareSetup()
    for (const dir of [setup.stateDir, join(setup.ownDir, "dist")]) {
      await mkdir(dir, { recursive: true })
      const { ctx } = setup
      const error = await toolError(
        Promise.resolve().then(() =>
          screenshotCompare.gate!(compareArgs({ current_dir: dir }), { ...ctx, options: { image_dirs: [dir] } }),
        ),
      )
      expect(error.code).toBe("forbidden")
      expect(error.details).toEqual({ setting: "image_dirs" })
    }
  })

  test("the baseline comes before the current directory", async () => {
    const setup = await compareSetup()
    const outside = await tempDir()
    const error = await gateOf(setup, compareArgs({ baseline_dir: "missing", current_dir: outside }))
    expect(error.code).toBe("not_found")
  })
})

describe("the gate refuses the output directory against the directories the tools keep", () => {
  test("the state directory, one inside it, the install directory and one that holds it are forbidden", async () => {
    const setup = await compareSetup()
    for (const dir of [setup.stateDir, join(setup.stateDir, "new"), setup.ownDir, dirname(setup.ownDir)]) {
      const error = await gateOf(setup, compareArgs(), dir)
      expect(error.code).toBe("forbidden")
      expect(error.message).toBe(FORBIDDEN_OUTPUT)
      expect(error.details).toEqual({ setting: "output_dir" })
    }
  })

  test("a directory that does not exist yet under a fine parent is allowed, and nothing is made", async () => {
    const setup = await compareSetup()
    await screenshotCompare.gate!(compareArgs(), setup.ctx)
    expect(await pathExists(setup.outputDir)).toBe(false)
  })

  test("a directory a call may not read is refused before it", async () => {
    const setup = await compareSetup()
    const error = await gateOf(setup, compareArgs({ baseline_dir: await tempDir() }), setup.stateDir)
    expect(error.details).toEqual({ setting: "image_dirs" })
  })
})

describe("the gate refuses two directories that are one", () => {
  test("the same directory twice is invalid_argument without a path", async () => {
    const setup = await compareSetup()
    const error = await gateOf(setup, compareArgs({ current_dir: "baseline" }))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe("The two directories are the same directory.")
  })

  test("a link to the other directory is the same directory", async () => {
    const setup = await compareSetup()
    await symlink(setup.baseline, join(setup.cwd, "link"))
    const error = await gateOf(setup, compareArgs({ current_dir: "link" }))
    expect(error.message).toBe("The two directories are the same directory.")
  })

  test("comes before the name of a directory that is the folder the images go to", async () => {
    const setup = await compareSetup()
    const outputDir = join(setup.cwd, "out")
    await mkdir(join(outputDir, "comparisons"), { recursive: true })
    const args = compareArgs({ baseline_dir: "out/comparisons", current_dir: "out/comparisons/" })
    expect((await gateOf(setup, args, outputDir)).message).toBe("The two directories are the same directory.")
  })
})

describe("the gate refuses the folder the images go to", () => {
  const SAVING = "is the folder a comparison saves into, or holds it. Name the directory that holds the screenshots."

  test.each([
    ["the folder itself", "out/comparisons"],
    ["the output directory, which holds it", "out"],
    ["the working directory, which holds it", "."],
  ])("%s is refused as the baseline, naming the side", async (_name, dir) => {
    const setup = await compareSetup()
    const outputDir = join(setup.cwd, "out")
    await mkdir(join(outputDir, "comparisons"), { recursive: true })
    const error = await gateOf(setup, compareArgs({ baseline_dir: dir, current_dir: "current" }), outputDir)
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe(`The baseline directory ${SAVING}`)
  })

  test("is refused as the current directory too, naming that side", async () => {
    const setup = await compareSetup()
    const outputDir = join(setup.cwd, "out")
    await mkdir(join(outputDir, "comparisons"), { recursive: true })
    const error = await gateOf(setup, compareArgs({ current_dir: "out/comparisons" }), outputDir)
    expect(error.message).toBe(`The current directory ${SAVING}`)
  })

  test("a folder that does not exist yet is judged all the same", async () => {
    const setup = await compareSetup()
    const error = await gateOf(setup, compareArgs({ baseline_dir: "." }), join(setup.cwd, "not", "yet"))
    expect(error.message).toBe(`The baseline directory ${SAVING}`)
  })

  test("a directory inside it, an earlier call's folder, is allowed", async () => {
    const setup = await compareSetup()
    const outputDir = join(setup.cwd, "out")
    const earlier = join(outputDir, "comparisons", "20260101-000000")
    await mkdir(earlier, { recursive: true })
    await screenshotCompare.gate!(compareArgs({ baseline_dir: "out/comparisons/20260101-000000" }), {
      ...setup.ctx,
      outputDir,
    })
    expect(await pathExists(earlier)).toBe(true)
  })
})

describe("the gate refuses too many names", () => {
  /** Writes `count` empty files that end in .png into `dir`. */
  async function fill(dir: string, count: number): Promise<void> {
    for (let index = 0; index < count; index++) await writeFile(join(dir, `n${index}.png`), "")
  }

  test("101 names on a side is invalid_argument naming the side and the limit; 100 are allowed", async () => {
    const setup = await compareSetup()
    await fill(setup.baseline, MAX_NAMES)
    await fill(setup.current, MAX_NAMES + 1)
    const error = await gateOf(setup)
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("The current directory")
    expect(error.details).toEqual({ max: MAX_NAMES })
    await fill(setup.baseline, MAX_NAMES + 1)
    expect((await gateOf(setup)).message).toContain("The baseline directory")
  })
})

describe("the gate refuses a bad compare_threshold setting", () => {
  test.each([["x"], [1.5], [256], [-1], [true]])("%p is invalid_argument naming the setting", async (value) => {
    const setup = await compareSetup({ compare_threshold: value as number })
    for (const args of [compareArgs(), compareArgs({ threshold: 3 })]) {
      const error = await gateOf(setup, args)
      expect(error.code).toBe("invalid_argument")
      expect(error.details).toEqual({ setting: "compare_threshold" })
    }
  })

  test("0 and 255 are allowed", async () => {
    for (const value of [0, 255]) {
      const setup = await compareSetup({ compare_threshold: value })
      await screenshotCompare.gate!(compareArgs(), setup.ctx)
    }
  })

  test("comes after the names", async () => {
    const setup = await compareSetup({ compare_threshold: 1.5 })
    for (let index = 0; index <= MAX_NAMES; index++) await writeFile(join(setup.baseline, `n${index}.png`), "")
    expect((await gateOf(setup)).details).toEqual({ max: MAX_NAMES })
  })
})

describe("a refused call", () => {
  test("lists nothing and creates nothing, through invoke", async () => {
    const setup = await compareSetup()
    await writeBoth([setup.baseline], "a.png")
    const opendir = spyOn(fs, "opendir")
    const refusals = [
      compareArgs({ current_dir: "baseline" }),
      compareArgs({ baseline_dir: await tempDir() }),
      compareArgs({ current_dir: "missing" }),
    ]
    for (const args of refusals) await toolError(invoke(screenshotCompare, args, setup.ctx))
    expect(opendir).not.toHaveBeenCalled()
    expect(await pathExists(setup.outputDir)).toBe(false)
    await screenshotCompare.gate!(compareArgs(), setup.ctx)
    expect(opendir).toHaveBeenCalledTimes(2)
  })
})
