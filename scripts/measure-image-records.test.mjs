import { describe, expect, test } from "bun:test"
import { ANSWER, REFUSAL } from "./measure-image-compare.mjs"
import { drawnRecord, fileRecord } from "./measure-image-records.mjs"
import { measuresOf, paintedRaw } from "./measure-image-pixels.mjs"

const GROUND = [255, 255, 255, 255]
const spec = {
  name: "rgb8-rect",
  form: "rgb8",
  width: 4,
  height: 3,
  ground: GROUND,
  parts: [{ box: [1, 1, 2, 1], color: [220, 30, 30, 255] }],
}
const raw = paintedRaw(spec)

/** The result of the tool for the pixels `bytes` of a 4x3 image, as the tool prints it. */
function toolFor(bytes) {
  const m = measuresOf(bytes, 4, 3)
  const part = ({ hex, alpha, pixels }) => ({ hex, alpha, pixels })
  const [x, y, width, height] = m.foreground.box ?? []
  return {
    result: {
      type: "png",
      width: 4,
      height: 3,
      stored: { bit_depth: 8, color: "rgb", interlaced: false },
      colors: m.colors.slice(0, 8).map(part),
      background: part(m.background),
      corners: Object.fromEntries(
        Object.entries(m.corners).map(([name, color]) => [name, { ...color, background: true }]),
      ),
      foreground: {
        pixels: m.foreground.pixels,
        ...(m.foreground.box && { box: { x, y, width, height } }),
        ...(m.foreground.color && { color: part(m.foreground.color) }),
        ...(m.foreground.contrast !== null && { contrast: m.foreground.contrast }),
      },
      alpha: m.alpha,
      counts: { pixels: 12, colors: m.colors.length, foreground: m.foreground.pixels, regions: 1 },
    },
  }
}

const reader = { file: "f.png", width: 4, height: 3, mode: "RGB", raw: "/x" }

describe("fileRecord", () => {
  test("holds both sides' pixels against each other when both read the file", () => {
    const record = fileRecord({ file: "f.png", tool: toolFor(raw), reader, raw })
    expect(record.refusal).toBeNull()
    expect(record.answers.every((one) => one.answer === ANSWER.agree)).toBe(true)
    expect(record.tool).toMatchObject({ type: "png", width: 4, height: 3 })
    expect(record.reader).toEqual({ mode: "RGB", width: 4, height: 3 })
  })

  test("counts a measure on which the sides differ", () => {
    const other = Uint8Array.from(raw)
    other[0] = 0
    const record = fileRecord({ file: "f.png", tool: toolFor(raw), reader, raw: other })
    expect(record.answers.filter((one) => one.answer === ANSWER.differ).map((one) => one.measure)).toContain("corners")
  })

  test("names who refused a file, and compares nothing", () => {
    const refused = { error: { code: "invalid_argument", message: "no image" } }
    const readerRefused = { file: "f.png", error: "OSError: broken" }
    const tool = fileRecord({ file: "f.png", tool: refused, reader, raw })
    expect(tool).toMatchObject({ refusal: REFUSAL.tool, answers: [], tool: { refused: "invalid_argument: no image" } })
    const only = fileRecord({ file: "f.png", tool: toolFor(raw), reader: readerRefused })
    expect(only).toMatchObject({ refusal: REFUSAL.reader, answers: [], reader: { refused: "OSError: broken" } })
    expect(fileRecord({ file: "f.png", tool: refused, reader: readerRefused }).refusal).toBe(REFUSAL.both)
  })
})

describe("drawnRecord", () => {
  test("holds the image three ways, and they agree when each says what was drawn", () => {
    const record = drawnRecord({ spec, tool: toolFor(raw), reader, raw })
    expect(record).toMatchObject({ name: "rgb8-rect", form: "rgb8", refusal: null })
    for (const answers of Object.values(record.ways))
      expect(answers.every((one) => one.answer === ANSWER.agree)).toBe(true)
  })

  test("finds the way that differs: a reader that decoded another color differs from what was drawn and from the tool", () => {
    const wrong = Uint8Array.from(raw)
    wrong.set([0, 0, 0, 255], 0)
    const record = drawnRecord({ spec, tool: toolFor(raw), reader, raw: wrong })
    const differs = (way) => record.ways[way].some((one) => one.answer === ANSWER.differ)
    expect([differs("tool_drawn"), differs("reader_drawn"), differs("tool_reader")]).toEqual([false, true, true])
  })

  test("leaves out the ways of a side that refused", () => {
    const refused = { error: { code: "invalid_argument", message: "no image" } }
    const record = drawnRecord({ spec, tool: refused, reader, raw })
    expect(record.refusal).toBe(REFUSAL.tool)
    expect(record.ways.tool_drawn).toBeNull()
    expect(record.ways.tool_reader).toBeNull()
    expect(record.ways.reader_drawn).not.toBeNull()
  })
})
