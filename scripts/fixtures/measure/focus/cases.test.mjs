import { describe, expect, test } from "bun:test"
import { FOCUS_CASES, pageOf } from "./index.mjs"

const FORBIDDEN = ["<iframe", "<object", "<embed", "autofocus", "http://", "https://", "@media"]
const NON_TEXT_TYPES = /type="(checkbox|radio|range|button|submit|reset|file|color|image)"/
const MAX_TEXT_FIELDS = 8

/** The start tag that carries an id, as `[tag, attributes]`, or null. */
function tagOf(one, id) {
  const source = `${one.body}\n${one.script ?? ""}`
  const found = new RegExp(`<(\\w+)\\b([^>]*\\bid="${id}"[^>]*)>`).exec(source)
  return found ? [found[1], found[2]] : null
}

function isTextField(one, id) {
  const tag = tagOf(one, id)
  if (!tag) return false
  const [name, attributes] = tag
  if (name === "textarea" || attributes.includes("contenteditable")) return true
  return name === "input" && !NON_TEXT_TYPES.test(attributes)
}

describe("focus cases", () => {
  test("there are 40 cases with unique names", () => {
    expect(FOCUS_CASES.length).toBe(40)
    const names = FOCUS_CASES.map((one) => one.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9-]*$/)
  })

  test("there are at least 150 stops in all", () => {
    const total = FOCUS_CASES.reduce((sum, one) => sum + one.stops.length, 0)
    expect(total).toBeGreaterThanOrEqual(150)
  })

  test("at most eight stops are text fields", () => {
    let count = 0
    for (const one of FOCUS_CASES) for (const stop of one.stops) if (isTextField(one, stop.id)) count += 1
    expect(count).toBeLessThanOrEqual(MAX_TEXT_FIELDS)
  })

  for (const one of FOCUS_CASES) {
    describe(one.name, () => {
      test("has the form of a case", () => {
        expect(one.about.length).toBeGreaterThan(0)
        expect(one.about).not.toMatch(/[<>&]/)
        expect(typeof one.css).toBe("string")
        expect(typeof one.body).toBe("string")
        if (one.script !== undefined) expect(typeof one.script).toBe("string")
        expect(one.stops.length).toBeGreaterThanOrEqual(3)
        expect(one.stops.length).toBeLessThanOrEqual(6)
      })

      test("has well-formed stops", () => {
        const source = `${one.body}\n${one.script ?? ""}`
        const ids = one.stops.map((stop) => stop.id)
        expect(new Set(ids).size).toBe(ids.length)
        for (const stop of one.stops) {
          expect(typeof stop.shows).toBe("boolean")
          expect(typeof stop.why).toBe("string")
          expect(stop.why.length).toBeGreaterThan(0)
          expect("was" in stop).toBe(false)
          expect(source).toMatch(new RegExp(`\\bid\\s*=\\s*["']${stop.id}["']`))
        }
      })

      test("uses nothing that loads or moves", () => {
        const page = pageOf(one)
        for (const word of FORBIDDEN) expect(page.includes(word)).toBe(false)
        expect(page.includes("</script>") ? one.script !== undefined : true).toBe(true)
        expect(`${one.css}${one.body}${one.script ?? ""}`).not.toContain("</script")
      })
    })
  }
})
