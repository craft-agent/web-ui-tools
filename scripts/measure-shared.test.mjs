import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { broke, interval, option, pool, share, tally, table, writeOut } from "./measure-shared.mjs"

describe("option", () => {
  test("gives the value after the flag", () => {
    expect(option(["a", "--out", "x.json"], "--out")).toBe("x.json")
  })

  test("gives nothing when the flag is absent or last", () => {
    expect(option(["a"], "--out")).toBeUndefined()
    expect(option(["a", "--out"], "--out")).toBeUndefined()
  })
})

describe("interval", () => {
  test("is the Wilson interval of known counts", () => {
    const none = interval(0, 10)
    expect(none.low).toBe(0)
    expect(none.high).toBeCloseTo(0.2775, 3)
    const half = interval(5, 10)
    expect(half.low).toBeCloseTo(0.2366, 3)
    expect(half.high).toBeCloseTo(0.7634, 3)
    const all = interval(10, 10)
    expect(all.low).toBeCloseTo(0.7225, 3)
    expect(all.high).toBe(1)
  })

  test("is nothing for an empty whole", () => {
    expect(interval(0, 0)).toBeUndefined()
  })
})

describe("share", () => {
  test("tells the count, the share and the interval", () => {
    expect(share(12, 34)).toBe("12 of 34 (35%, 21% to 52%)")
  })

  test("tells only the count of an empty whole", () => {
    expect(share(0, 0)).toBe("0 of 0")
  })
})

describe("tally", () => {
  test("counts by key in the order the keys are first met", () => {
    const counts = tally(["b", "a", "b", "c", "a", "b"], (one) => one)
    expect([...counts]).toEqual([
      ["b", 3],
      ["a", 2],
      ["c", 1],
    ])
  })
})

describe("table", () => {
  test("writes a header, a separator and a line per row", () => {
    expect(table(["a", "b"], [[1, "x"]])).toBe("| a | b |\n| --- | --- |\n| 1 | x |")
  })

  test("escapes a bar, turns a line break into a space and empties undefined and null", () => {
    expect(table(["h"], [["a|b"], ["c\nd"], [undefined], [null]])).toBe(
      "| h |\n| --- |\n| a\\|b |\n| c d |\n|  |\n|  |",
    )
  })
})

describe("writeOut", () => {
  let directory

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "measure-shared-"))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  test("writes JSON under new directories and gives the path", async () => {
    const file = join(directory, "deep", "er", "out.json")
    expect(writeOut(["--out", file], { a: 1 })).toBe(file)
    expect(await readFile(file, "utf8")).toBe('{\n  "a": 1\n}\n')
  })

  test("writes nothing without --out", () => {
    expect(writeOut([], { a: 1 })).toBeUndefined()
  })
})

describe("pool", () => {
  const later = (ms) => new Promise((done) => setTimeout(done, ms))

  test("gives the results in the items' order and never runs more than jobs at once", async () => {
    let running = 0
    let most = 0
    const results = await pool([30, 5, 20, 1, 10], 2, async (ms, index) => {
      running += 1
      most = Math.max(most, running)
      await later(ms)
      running -= 1
      return `${index}:${ms}`
    })
    expect(results).toEqual(["0:30", "1:5", "2:20", "3:1", "4:10"])
    expect(most).toBe(2)
  })

  test("gives nothing for no items", async () => {
    expect(await pool([], 3, async () => 1)).toEqual([])
  })

  test("rejects when one item rejects", async () => {
    const work = async (item) => {
      if (item === 2) throw new Error("no")
      return item
    }
    await expect(pool([1, 2, 3], 2, work)).rejects.toThrow("no")
  })
})

describe("broke", () => {
  const exitCode = process.exitCode ?? 0
  const error = console.error

  afterEach(() => {
    process.exitCode = exitCode
    console.error = error
  })

  test("tells the first line and sets the exit code", () => {
    const told = []
    console.error = (line) => told.push(line)
    broke(new Error("first\nsecond"))
    expect(told).toEqual(["broke: first"])
    expect(process.exitCode).toBe(1)
  })
})
