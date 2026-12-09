import { describe, expect, test } from "bun:test"
import { PAGE_CHECKS } from "../schemas"
import { PAGE_CHECK_SPECS } from "./index"

describe("the list of checks", () => {
  test("holds one check for each name, in the order of PAGE_CHECKS", () => {
    expect(PAGE_CHECK_SPECS.map((spec) => spec.name)).toEqual([...PAGE_CHECKS])
  })

  test("marks the checks that read only what the load showed as needing no ready page", () => {
    const unready = PAGE_CHECK_SPECS.filter((spec) => !spec.needsReadyPage)
    expect(unready.map((spec) => spec.name)).toEqual(["errors", "requests"])
  })
})
