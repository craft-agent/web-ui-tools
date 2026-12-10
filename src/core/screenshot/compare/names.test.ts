import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ToolError } from "../../errors"
import { MAX_NAMES, pairNames, screenshotNames } from "./names"

let root: string

/** The error `screenshotNames` throws for `dir`, or a failure of the test when it throws none. */
async function refusal(dir: string, side: "baseline" | "current" = "baseline"): Promise<ToolError> {
  try {
    await screenshotNames(dir, side)
  } catch (error) {
    if (error instanceof ToolError) return error
    throw error
  }
  throw new Error("no error")
}

/** Makes an empty file `name` in the directory `dir` under the root. */
function touch(dir: string, name: string): void {
  writeFileSync(join(root, dir, name), "")
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "names-")))
  mkdirSync(join(root, "shots"))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe("screenshotNames", () => {
  test("takes the names that end in .png in any case", async () => {
    for (const name of ["a.png", "b.PNG", "c.Png"]) touch("shots", name)
    expect(await screenshotNames(join(root, "shots"), "baseline")).toEqual(["a.png", "b.PNG", "c.Png"])
  })

  test.each([".png.txt", "png", "x.png ", "screenshots.json", ".hidden.png", "._x.png", ".png", "pngx"])(
    "does not take %j",
    async (name) => {
      touch("shots", name)
      touch("shots", "ok.png")
      expect(await screenshotNames(join(root, "shots"), "baseline")).toEqual(["ok.png"])
    },
  )

  test("does not enter a subdirectory, but a directory named x.png is a name", async () => {
    mkdirSync(join(root, "shots", "sub"))
    touch("shots/sub", "inner.png")
    mkdirSync(join(root, "shots", "x.png"))
    touch("shots/x.png", "deeper.png")
    expect(await screenshotNames(join(root, "shots"), "baseline")).toEqual(["x.png"])
  })

  test("takes a link named x.png as a name without following it", async () => {
    symlinkSync(join(root, "nowhere"), join(root, "shots", "x.png"))
    expect(await screenshotNames(join(root, "shots"), "current")).toEqual(["x.png"])
  })

  test("sorts by code unit, so B.png comes before a.png", async () => {
    for (const name of ["a.png", "B.png", "_.png", "10.png", "9.png"]) touch("shots", name)
    expect(await screenshotNames(join(root, "shots"), "baseline")).toEqual([
      "10.png",
      "9.png",
      "B.png",
      "_.png",
      "a.png",
    ])
  })

  test("is empty for a directory with no screenshot", async () => {
    expect(await screenshotNames(join(root, "shots"), "baseline")).toEqual([])
  })
})

describe("the limit", () => {
  test("accepts exactly MAX_NAMES names", async () => {
    for (let n = 0; n < MAX_NAMES; n++) touch("shots", `p${String(n).padStart(3, "0")}.png`)
    touch("shots", "notes.txt")
    expect(await screenshotNames(join(root, "shots"), "baseline")).toHaveLength(MAX_NAMES)
  })

  test("refuses one more, naming the side and the limit", async () => {
    for (let n = 0; n <= MAX_NAMES; n++) touch("shots", `p${String(n).padStart(3, "0")}.png`)
    const error = await refusal(join(root, "shots"), "current")
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe(
      "The current directory holds more than 100 names that end in .png; a comparison takes at most 100 on each side.",
    )
    expect(error.details).toEqual({ max: MAX_NAMES })
    expect(error.message).not.toContain(root)
  })
})

describe("a directory that cannot be listed", () => {
  test("is not_found when it is missing, without its path", async () => {
    const error = await refusal(join(root, "missing"))
    expect(error.code).toBe("not_found")
    expect(error.message).toBe("The baseline directory does not exist.")
    expect(error.message).not.toContain(root)
  })

  test("is not_found for a file, since no directory is there", async () => {
    touch("shots", "file.png")
    expect((await refusal(join(root, "shots", "file.png"), "current")).message).toBe(
      "The current directory does not exist.",
    )
  })

  test.skipIf(process.getuid?.() === 0)("is forbidden when it has no read permission", async () => {
    mkdirSync(join(root, "closed"))
    chmodSync(join(root, "closed"), 0o000)
    try {
      const error = await refusal(join(root, "closed"))
      expect(error.code).toBe("forbidden")
      expect(error.message).toBe("The baseline directory could not be listed.")
      expect(error.message).not.toContain(root)
    } finally {
      chmodSync(join(root, "closed"), 0o700)
    }
  })
})

describe("pairNames", () => {
  test("pairs the names on both sides and lists the others apart, in order", () => {
    expect(pairNames(["a.png", "b.png", "d.png"], ["b.png", "c.png", "d.png"])).toEqual({
      both: ["b.png", "d.png"],
      onlyBaseline: ["a.png"],
      onlyCurrent: ["c.png"],
    })
  })

  test("pairs exactly, so A.png and a.png do not pair", () => {
    expect(pairNames(["A.png"], ["a.png"])).toEqual({ both: [], onlyBaseline: ["A.png"], onlyCurrent: ["a.png"] })
  })

  test("takes empty inputs", () => {
    expect(pairNames([], [])).toEqual({ both: [], onlyBaseline: [], onlyCurrent: [] })
    expect(pairNames(["a.png"], [])).toEqual({ both: [], onlyBaseline: ["a.png"], onlyCurrent: [] })
    expect(pairNames([], ["a.png"])).toEqual({ both: [], onlyBaseline: [], onlyCurrent: ["a.png"] })
  })
})
