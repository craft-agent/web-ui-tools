import { describe, expect, test } from "bun:test"
import {
  byCount,
  dollars,
  endedSection,
  notRunSection,
  packageLines,
  ratio,
  section,
  shareOrNone,
} from "./measure-skill-print.mjs"

describe("ratio and shareOrNone", () => {
  test("a whole of 0 is none", () => {
    expect(ratio(0, 0)).toBe("none")
    expect(shareOrNone(0, 0)).toBe("none")
  })

  test("a whole above 0 gives the count, and the share with its interval", () => {
    expect(ratio(1, 4)).toBe("1 of 4")
    expect(shareOrNone(1, 4)).toMatch(/^1 of 4 \(25%, \d+% to \d+%\)$/)
  })
})

describe("dollars", () => {
  test("gives two decimals", () => {
    expect(dollars(0)).toBe("$0.00")
    expect(dollars(1.5)).toBe("$1.50")
    expect(dollars(0.126)).toBe("$0.13")
  })
})

describe("section", () => {
  test("joins the heading, the note and the body with blank lines", () => {
    expect(section("## H", "A note.", "body")).toBe("## H\n\nA note.\n\nbody")
  })

  test("leaves out an absent note, and says None. for an empty body", () => {
    expect(section("## H", undefined, "body")).toBe("## H\n\nbody")
    expect(section("## H", "A note.", "")).toBe("## H\n\nA note.\n\nNone.")
  })
})

describe("byCount", () => {
  test("puts the most first and keeps the order of ties", () => {
    expect(byCount({ a: 1, b: 3, c: 1, d: 3 })).toEqual([
      ["b", 3],
      ["d", 3],
      ["a", 1],
      ["c", 1],
    ])
  })
})

describe("packageLines", () => {
  const data = { claude: "2.1.0", plugin: { name: "pkg", version: "1.2.3" }, skills: ["a", "b"] }

  test("gives the version, the package and the models, most sessions first", () => {
    expect(packageLines(data, { x: 1, y: 2 })).toEqual([
      "- Claude Code: 2.1.0",
      "- The package: pkg 1.2.3, with 2 skills: a, b",
      "- Model: y (2 sessions), x (1 sessions)",
    ])
  })

  test("says when the version or the model is not known", () => {
    const [claude, , model] = packageLines({ ...data, claude: undefined }, {})
    expect(claude).toBe("- Claude Code: not read")
    expect(model).toBe("- Model: not read from any trace")
  })
})

describe("endedSection and notRunSection", () => {
  test("the ways the sessions ended come as a table, the cap first", () => {
    expect(endedSection({ done: 3, cap: 1 })).toBe(
      [
        "## How the sessions ended",
        "",
        "| Ended | Sessions |",
        "| --- | --- |",
        "| At the cap of turns | 1 |",
        "| By finishing | 3 |",
      ].join("\n"),
    )
  })

  test("the sessions that did not run are listed, or None.", () => {
    expect(notRunSection(["- one", "- two"])).toBe("## Not run\n\n- one\n- two")
    expect(notRunSection([])).toBe("## Not run\n\nNone.")
  })
})
