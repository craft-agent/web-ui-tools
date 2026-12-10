import { describe, expect, test } from "bun:test"
import {
  PROPERTIES,
  TEXT,
  clipHidesAll,
  distinctGeometries,
  distinctStates,
  faultOf,
  movesVerdict,
  parseDrag,
  parseMoves,
  readVerdict,
  reducedVerdict,
} from "./check-motion-states.mjs"

/** A sample of an element at rest, with the fields given in its place. */
function sample(fields = {}) {
  const rest = { x: 48, y: 120, width: 200, height: 40 }
  for (const property of PROPERTIES) rest[property] = "none"
  return { ...rest, [TEXT]: "", opacity: "1", visibility: "visible", ...fields }
}

/** The samples of an element that rises by `distance` in `steps` equal steps. */
function rise(distance, steps) {
  return Array.from({ length: steps + 1 }, (_, step) => sample({ y: 120 - (distance * step) / steps }))
}

/** The samples of an element that fades in without changing place. */
const fade = [sample({ opacity: "0" }), sample({ opacity: "0.4" }), sample({ opacity: "0.8" }), sample()]

/** A section that follows the protocol. */
const section = {
  name: "parallax",
  trigger: "progress",
  drag: null,
  frame: null,
  reduced: null,
  moves: null,
  watched: 1,
  controls: 0,
}

describe("the states of a list of samples", () => {
  test("counts each state once, however often it comes back", () => {
    expect(distinctStates([])).toBe(0)
    expect(distinctStates([sample(), sample(), sample()])).toBe(1)
    expect(distinctStates([sample(), sample({ y: 100 }), sample(), sample({ y: 100 })])).toBe(2)
    expect(distinctStates(rise(8, 4))).toBe(5)
  })

  test("counts a change of any property that is read as a state", () => {
    for (const property of PROPERTIES) expect(distinctStates([sample(), sample({ [property]: "changed" })])).toBe(2)
  })

  test("counts a fade or a change of color as no new geometry", () => {
    expect(distinctStates(fade)).toBe(4)
    expect(distinctGeometries(fade)).toBe(1)
    const colors = ["color", "background-color", "filter", "stroke-dashoffset", "visibility", TEXT]
    expect(distinctGeometries(colors.map((property) => sample({ [property]: "changed" })))).toBe(1)
  })

  test("counts the rectangle, the transforms and the clip path as geometry", () => {
    const geometry = [
      "x",
      "y",
      "width",
      "height",
      "transform",
      "translate",
      "scale",
      "rotate",
      "clip-path",
      "d",
      "offset-distance",
    ]
    for (const field of geometry) expect(distinctGeometries([sample(), sample({ [field]: "changed" })])).toBe(2)
  })
})

describe("the verdict that a demo moves", () => {
  test("passes when one watched element passes through three states, and notes what moved", () => {
    expect(movesVerdict([[sample(), sample()], rise(8, 2)])).toEqual({ passed: true, detail: "", note: "y" })
    expect(movesVerdict([fade])).toEqual({ passed: true, detail: "", note: "opacity" })
  })

  test("with the fields a demo names, passes only when one element moved in every one of them", () => {
    const fadeAndRise = fade.map((state, step) => ({ ...state, y: 120 - step }))
    expect(movesVerdict([fadeAndRise], ["opacity", "y"]).passed).toBe(true)
    expect(movesVerdict([fade, rise(8, 4)], ["opacity"]).passed).toBe(true)
    const apart = movesVerdict([fade, rise(8, 4)], ["opacity", "y"])
    expect(apart.passed).toBe(false)
    expect(apart.detail).toContain("opacity, y did not move in one element")
  })

  test("with the fields a demo names, fails a motion of something else, and names what did not move", () => {
    const verdict = movesVerdict([rise(8, 4)], ["scale", "y"])
    expect(verdict.passed).toBe(false)
    expect(verdict.detail).toBe("scale did not move in one element; what moved: y")
    const jump = [sample(), sample({ scale: "0.9" }), sample({ scale: "0.9", y: 100 }), sample({ scale: "0.9", y: 80 })]
    expect(movesVerdict([jump], ["scale"]).passed).toBe(false)
  })

  test("fails a change at once, though each of two elements changed", () => {
    const jump = [sample(), sample({ y: 100 }), sample({ y: 100 })]
    const verdict = movesVerdict([jump, [sample(), sample({ opacity: "0" })]])
    expect(verdict.passed).toBe(false)
    expect(verdict.detail).toContain("at once")
  })

  test("fails when nothing changed, or nothing was sampled", () => {
    expect(movesVerdict([[sample(), sample(), sample()]])).toEqual({ passed: false, detail: "nothing changed" })
    expect(movesVerdict([]).passed).toBe(false)
    expect(movesVerdict([[]]).passed).toBe(false)
  })
})

describe("the verdict that nothing travels under reduced motion", () => {
  test("passes a fade, a change of color and a change of place at once", () => {
    const jump = [sample(), sample(), sample({ y: 100, height: 60 }), sample({ y: 100, height: 60 })]
    expect(reducedVerdict([fade, jump])).toEqual({ passed: true, detail: "" })
    expect(reducedVerdict([])).toEqual({ passed: true, detail: "" })
  })

  test("fails an element that passes through three places, and names it with what changed", () => {
    const verdict = reducedVerdict([fade, rise(8, 2)])
    expect(verdict.passed).toBe(false)
    expect(verdict.detail).toBe("watched element 2 took 3 geometries (y)")
  })

  test("fails a transform that travels while the rectangle is rounded to one place", () => {
    const turn = ["rotate(0deg)", "rotate(0.1deg)", "rotate(0.2deg)"].map((transform) => sample({ transform }))
    expect(reducedVerdict([turn]).passed).toBe(false)
  })
})

describe("the verdict that the content shows with scripts off", () => {
  const shown = { visible: true, hasArea: true, clipPath: "none" }

  test("passes when every element is visible, has an area and is not clipped away", () => {
    expect(readVerdict([shown, { ...shown, clipPath: "inset(0px 50% 0px 0px)" }])).toEqual({ passed: true, detail: "" })
  })

  test("fails an element that is hidden, has no area or is clipped away, each for its reason", () => {
    expect(readVerdict([shown, { ...shown, visible: false }]).detail).toContain("element 2 of 2 is hidden")
    expect(readVerdict([{ ...shown, hasArea: false }]).detail).toBe("element 1 of 1 has no area")
    expect(readVerdict([{ ...shown, clipPath: "inset(100%)" }]).detail).toContain("clipped away by inset(100%)")
  })

  test("fails a demo with nothing to read", () => {
    expect(readVerdict([]).passed).toBe(false)
  })
})

describe("the distance of a drag", () => {
  test("reads two numbers, with their sign, fraction and spaces", () => {
    expect(parseDrag("120,0")).toEqual({ dx: 120, dy: 0 })
    expect(parseDrag(" -80 , 40.5 ")).toEqual({ dx: -80, dy: 40.5 })
    expect(parseDrag("+12,.5")).toEqual({ dx: 12, dy: 0.5 })
  })

  test("is nothing when absent, when not two numbers and when it moves nowhere", () => {
    for (const text of [null, undefined, "", "120", "120,", "1,2,3", "left,0", "12px,0", "1e3,0", "0,0"])
      expect(parseDrag(text)).toBeUndefined()
  })
})

describe("a clip path that leaves nothing", () => {
  test("is an inset whose sides meet", () => {
    const hidden = [
      "inset(100%)",
      "inset(50%)",
      "inset(0px 100% 0px 0px)",
      "inset(0px 0px 100%)",
      "inset(0px 40% 0px 60%)",
      "inset(100% round 8px)",
      "inset(0px 100% 0px 0px) border-box",
    ]
    for (const clipPath of hidden) expect(clipHidesAll(clipPath)).toBe(true)
  })

  test("is a circle or an ellipse with no radius", () => {
    for (const clipPath of ["circle(0px at 50% 50%)", "circle(0%)", "circle(0px)", "ellipse(0px 40px at 50% 50%)"])
      expect(clipHidesAll(clipPath)).toBe(true)
  })

  test("is no shape that shows something, and no shape this check cannot read", () => {
    const shown = [
      "none",
      "",
      null,
      "inset(0px)",
      "inset(10% 20%)",
      "inset(0px 99% 0px 0px)",
      "inset(120px)",
      "circle(50% at 50% 50%)",
      "circle(at 50% 50%)",
      "ellipse(40px 20px at 50% 50%)",
      "polygon(0px 0px, 0px 0px, 0px 0px)",
      'path("M 0 0 Z")',
    ]
    for (const clipPath of shown) expect(clipHidesAll(clipPath)).toBe(false)
  })
})

describe("what a section breaks of the protocol", () => {
  test("is nothing for a section that follows it", () => {
    expect(faultOf(section)).toBeUndefined()
    expect(faultOf({ ...section, frame: "viewport", reduced: "same", controls: 1 })).toBeUndefined()
    expect(faultOf({ ...section, trigger: "drag", drag: "0,-40" })).toBeUndefined()
  })

  test("names a missing or unknown trigger, a missing watch and a drag with no distance", () => {
    expect(faultOf({ ...section, trigger: null })).toContain("no data-trigger")
    expect(faultOf({ ...section, trigger: "click" })).toContain('"click"')
    expect(faultOf({ ...section, watched: 0 })).toContain("data-watch")
    expect(faultOf({ ...section, trigger: "drag" })).toContain("no data-drag")
    expect(faultOf({ ...section, trigger: "drag", drag: "far" })).toContain('"far"')
  })

  test("names an empty name, a second control and a mark with a value it does not have", () => {
    expect(faultOf({ ...section, name: " " })).toContain("data-entry")
    expect(faultOf({ ...section, controls: 2 })).toContain("data-control")
    expect(faultOf({ ...section, frame: "window" })).toContain('"window"')
    expect(faultOf({ ...section, reduced: "none" })).toContain('"none"')
  })

  test("names a field of data-moves that no state has", () => {
    expect(faultOf({ ...section, moves: "opacity  translate" })).toBeUndefined()
    expect(faultOf({ ...section, moves: "opacity top" })).toContain("names top")
  })
})

describe("the fields a demo says move", () => {
  test("are read in the order written, whatever the space between them", () => {
    expect(parseMoves(" opacity   translate\n")).toEqual(["opacity", "translate"])
  })

  test("are none when the mark is absent or empty", () => {
    for (const text of [null, undefined, "", "  "]) expect(parseMoves(text)).toEqual([])
  })
})
