import { describe, expect, test } from "bun:test"
import { isToolError, type ToolError } from "../errors"
import { pageLoadsOf, planLoads } from "./plan"
import { MAX_LOADS } from "./protocol"

const pages = [
  { name: "home", url: "http://localhost:3000/" },
  { name: "about", url: "http://localhost:3000/about" },
]
const both = { viewports: ["1440x900", "375x812-touch"], color_schemes: ["light", "dark"] }

function refusal(read: () => unknown): ToolError {
  try {
    read()
  } catch (error) {
    if (isToolError(error)) return error
    throw error
  }
  throw new Error("it was planned")
}

describe("planLoads", () => {
  const plan = planLoads({ pages, ...both }, undefined)

  test("goes by page, then viewport, then color scheme", () => {
    expect(plan.loads.map((load) => `${load.page.name} ${load.viewport.label} ${load.colorScheme}`)).toEqual([
      "home 1440x900 light",
      "home 1440x900 dark",
      "home 375x812-touch light",
      "home 375x812-touch dark",
      "about 1440x900 light",
      "about 1440x900 dark",
      "about 375x812-touch light",
      "about 375x812-touch dark",
    ])
  })

  test("numbers the loads from 1", () => {
    expect(plan.loads.map((load) => load.id)).toEqual(Array.from({ length: 8 }, (_, index) => `load-${index + 1}`))
  })

  test("keeps the viewports and color schemes it settled on", () => {
    expect(plan.viewports.map((viewport) => viewport.label)).toEqual(both.viewports)
    expect(plan.colorSchemes).toEqual(["light", "dark"])
  })

  test("takes what the settings say when a call names none", () => {
    const set = planLoads({ pages }, { viewports: ["800x600"], color_schemes: ["dark"] })
    expect(set.loads).toHaveLength(2)
    expect(set.loads[0]?.colorScheme).toBe("dark")
  })

  test("refuses a name used twice", () => {
    const error = refusal(() => planLoads({ pages: [pages[0]!, pages[0]!] }, undefined))
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toBe('The page name "home" is used twice; a name is unique in a call.')
  })

  test("refuses more loads than a call may make", () => {
    const many = Array.from({ length: 5 }, (_, index) => ({ name: `p${index}`, url: "http://localhost:3000/" }))
    const error = refusal(() =>
      planLoads(
        { pages: many, viewports: ["800x600", "900x600", "1000x600"], color_schemes: ["light", "dark"] },
        undefined,
      ),
    )
    expect(error.code).toBe("invalid_argument")
    expect(error.message).toContain("30")
    expect(error.details).toEqual({ max: MAX_LOADS })
  })
})

describe("pageLoadsOf", () => {
  const plan = planLoads({ pages: [pages[0]!], ...both }, undefined)

  test("maps each load, carrying touch and leaving the loader's defaults", () => {
    const loads = pageLoadsOf(plan)
    expect(loads[0]).toEqual({
      id: "load-1",
      url: "http://localhost:3000/",
      viewport: { width: 1440, height: 900 },
      colorScheme: "light",
      touch: false,
    })
    expect(loads[2]?.touch).toBe(true)
    expect(loads[0]).not.toHaveProperty("waitFor")
    expect(loads[0]).not.toHaveProperty("steps")
  })

  test("adds waitFor and the steps when given", () => {
    const step = { kind: "screenshot", name: "shot" } as const
    const loads = pageLoadsOf(plan, { waitFor: "#app", steps: (load) => (load.id === "load-1" ? [step] : []) })
    expect(loads[0]).toMatchObject({ waitFor: "#app", steps: [step] })
    expect(loads[1]).toMatchObject({ waitFor: "#app" })
    expect(loads[1]).not.toHaveProperty("steps")
  })
})
