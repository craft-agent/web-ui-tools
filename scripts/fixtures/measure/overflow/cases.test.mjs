import { describe, expect, test } from "bun:test"
import { OVERFLOW_CASES, pageOf } from "./index.mjs"

const hasId = (one, id) => new RegExp(`id=["']${id}["']`).test(`${one.body}\n${one.script ?? ""}`)

describe("overflow cases", () => {
  test("there are 40 cases with unique names", () => {
    expect(OVERFLOW_CASES.length).toBe(40)
    expect(new Set(OVERFLOW_CASES.map((one) => one.name)).size).toBe(40)
  })

  for (const one of OVERFLOW_CASES) {
    test(`${one.name} is well formed`, () => {
      expect(one.name).toMatch(/^[a-z][a-z0-9-]*$/)
      expect(one.about.length).toBeGreaterThan(0)
      expect(one.about).not.toMatch(/[<>&]/)
      expect(typeof one.css).toBe("string")
      expect(typeof one.body).toBe("string")
      if ("meta" in one) expect(typeof one.meta).toBe("boolean")
      expect(["fits", "scrolls", "cut"]).toContain(one.desktop)
      expect(["fits", "scrolls", "cut", "shrunk"]).toContain(one.phone)
      if (one.desktop === "fits" && one.phone === "fits") {
        expect(one.cause).toBeNull()
      } else {
        expect(typeof one.cause).toBe("string")
        expect(hasId(one, one.cause)).toBe(true)
      }
      expect(typeof one.why).toBe("string")
      expect(one.why.length).toBeGreaterThan(0)
      for (const text of [one.body, one.css, one.script ?? ""]) {
        expect(text).not.toMatch(/https?:\/\/|<\/script/)
      }
      if (one.body.includes("<iframe")) expect(one.body).toContain("srcdoc=")
      expect(pageOf(one)).toContain("<body>")
    })
  }

  test("about half fit at both sizes", () => {
    const fits = OVERFLOW_CASES.filter((one) => one.desktop === "fits" && one.phone === "fits")
    expect(fits.length).toBeGreaterThanOrEqual(16)
    expect(OVERFLOW_CASES.length - fits.length).toBeGreaterThanOrEqual(16)
  })
})
