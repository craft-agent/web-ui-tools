import { describe, expect, test } from "bun:test"
import {
  DIRECTIONS,
  FAMILIES,
  RATIOS,
  SIZES,
  STRINGS,
  findOf,
  greyFor,
  greyHex,
  gridImages,
  normalized,
  pageOf,
} from "./measure-image-grid.mjs"
import { contrastOf } from "./measure-image-pixels.mjs"

const images = gridImages()

describe("STRINGS", () => {
  test("has ten pairs for each language", () => {
    for (const { pairs } of Object.values(STRINGS)) expect(pairs).toHaveLength(10)
  })

  test("holds each pair to its rule: after NFKC, lower case and no white space, exactly one character differs", () => {
    for (const { pairs } of Object.values(STRINGS)) {
      for (const [drawn, changed] of pairs) {
        const [a, b] = [[...normalized(drawn)], [...normalized(changed)]]
        expect([drawn, a.length]).toEqual([drawn, b.length])
        expect([drawn, a.filter((character, at) => character !== b[at]).length]).toEqual([drawn, 1])
      }
    }
  })

  test("has no changed string that is part of a string drawn in its language", () => {
    for (const { pairs } of Object.values(STRINGS)) {
      const drawn = pairs.map(([text]) => normalized(text))
      for (const [, changed] of pairs) {
        for (const text of drawn) expect([changed, text.includes(normalized(changed))]).toEqual([changed, false])
      }
    }
  })

  test("changes the first character of the second Japanese pair to the kanji and the third's long vowel mark to one", () => {
    const { pairs } = STRINGS.jpn
    expect(pairs[1][0].codePointAt(0)).toBe(0x30ed)
    expect(pairs[1][1].codePointAt(0)).toBe(0x53e3)
    expect(pairs[2][0].includes(String.fromCodePoint(0x30fc))).toBe(true)
    expect(pairs[2][1].includes(String.fromCodePoint(0x4e00))).toBe(true)
    expect(pairs[2][1].includes(String.fromCodePoint(0x30fc))).toBe(false)
  })
})

describe("greyFor", () => {
  test("takes black on white for 21 and white on black for 21", () => {
    expect(greyFor(21, "dark")).toEqual({ grey: 0, hex: "#000000", ratio: 21 })
    expect(greyFor(21, "light")).toEqual({ grey: 255, hex: "#ffffff", ratio: 21 })
  })

  test("takes the grey whose ratio is nearest the target and keeps the ratio it has", () => {
    for (const direction of DIRECTIONS) {
      for (const target of RATIOS) {
        const { grey, hex, ratio } = greyFor(target, direction)
        const against = (other) => (direction === "dark" ? contrastOf("#ffffff", other) : contrastOf(other, "#000000"))
        expect(ratio).toBe(direction === "dark" ? contrastOf(hex, "#ffffff") : contrastOf(hex, "#000000"))
        for (const other of [grey - 1, grey + 1].filter((one) => one >= 0 && one <= 255)) {
          expect(Math.abs(ratio - target)).toBeLessThanOrEqual(Math.abs(against(greyHex(other)) - target))
        }
      }
    }
  })

  test("gives each target its own grey on a ground, and the targets in falling order of ratio", () => {
    for (const direction of DIRECTIONS) {
      const found = RATIOS.map((target) => greyFor(target, direction))
      expect(new Set(found.map((one) => one.grey)).size).toBe(RATIOS.length)
      const ratios = found.map((one) => one.ratio)
      expect(ratios).toEqual([...ratios].sort((a, b) => b - a))
    }
  })

  test("reaches text a few levels off its ground at the faint end", () => {
    expect(RATIOS).toEqual([21, 4.5, 2, 1.5, 1.1, 1.05, 1.02, 1.01])
    const off = (target) => 255 - greyFor(target, "dark").grey
    expect([off(1.05), off(1.02), off(1.01)]).toEqual([...[off(1.05), off(1.02), off(1.01)]].sort((a, b) => b - a))
    expect(off(1.01)).toBeLessThanOrEqual(2)
  })

  test("is a grey between the ground and its opposite, near the ratio asked", () => {
    for (const direction of DIRECTIONS) {
      const { grey, ratio } = greyFor(4.5, direction)
      expect(grey).toBeGreaterThan(0)
      expect(grey).toBeLessThan(255)
      expect(Math.abs(ratio - 4.5)).toBeLessThan(0.05)
    }
  })
})

describe("gridImages", () => {
  test("is 512 images, one for each language, size, ratio, direction and typeface", () => {
    expect(images).toHaveLength(2 * SIZES.length * RATIOS.length * 2 * FAMILIES.length)
    expect(images).toHaveLength(512)
    expect(new Set(images.map((image) => image.id)).size).toBe(512)
    expect(
      new Set(
        images.map((image) => `${image.language} ${image.size} ${image.target} ${image.direction} ${image.family}`),
      ).size,
    ).toBe(512)
  })

  test("gives each image the ratio it really has, near its target", () => {
    for (const { target, ratio } of images) expect(Math.abs(ratio - target) / target).toBeLessThan(0.05)
  })

  test("looks for the ten drawn strings, then the ten changed ones, twenty in all", () => {
    const image = images.find((one) => one.language === "jpn")
    expect(findOf(image)).toHaveLength(20)
    expect(findOf(image).slice(0, 10)).toEqual(STRINGS.jpn.pairs.map(([text]) => text))
    expect(findOf(image).slice(10)).toEqual(STRINGS.jpn.pairs.map(([, text]) => text))
  })
})

describe("pageOf", () => {
  const image = images.find((one) => one.id === "eng-12px-4.5-dark-serif")
  const page = pageOf(image)

  test("sets the language, the font, the colors, the padding and no wrapping", () => {
    expect(page).toContain('<html lang="en">')
    expect(page).toContain("font:12px/2 serif")
    expect(page).toContain("padding:24px")
    expect(page).toContain("white-space:nowrap")
    expect(page).toContain(`color:${image.hex}`)
    expect(page).toContain("background:#ffffff")
  })

  test("holds the ten strings, a line each", () => {
    expect(page.match(/<div>/g)).toHaveLength(10)
    expect(page).toContain("<div>Save changes</div>")
  })

  test("sets a Japanese page's language and a light text on a black ground", () => {
    const light = pageOf(images.find((one) => one.language === "jpn" && one.direction === "light"))
    expect(light).toContain('<html lang="ja">')
    expect(light).toContain("background:#000000")
  })
})
