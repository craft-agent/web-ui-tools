import { describe, expect, test } from "bun:test"
import { MODES, modeOf, motionOf } from "./measure-skill-build-motion.mjs"

/** The entry of an element in a snapshot: the parts given are laid over a shown box at the origin. */
const entry = (parts = {}) => ({ x: 0, y: 0, width: 100, height: 20, opacity: 1, shown: true, ...parts })

/** The snapshots of elements: `perElement[i][t]` is element `i` at time `t`; the first of each is given its name. */
const snapshotsOf = (names, perElement) =>
  perElement[0].map((_, time) =>
    perElement.map((own, at) => ({ ...own[time], ...(time === 0 && { name: names[at] }) })),
  )

describe("modeOf", () => {
  test("counts nothing for elements that stay as they are", () => {
    const still = [entry(), entry(), entry()]
    expect(modeOf(snapshotsOf(["section#a"], [still]))).toEqual({
      watched: 1,
      changed: 0,
      travelled: 0,
      hidden: 0,
      movers: [],
    })
  })

  test("counts a box that changes once as changed, not travelled", () => {
    const jump = [entry(), entry(), entry({ y: 40 }), entry({ y: 40 })]
    expect(modeOf(snapshotsOf(["li.course"], [jump]))).toMatchObject({
      watched: 1,
      changed: 1,
      travelled: 0,
      movers: [],
    })
  })

  test("counts a box that passes through five places as travelled, with its description", () => {
    const rise = [0, 6, 12, 18, 24].map((y) => entry({ y }))
    const still = rise.map(() => entry())
    expect(modeOf(snapshotsOf(["p", "li.course"], [still, rise]))).toMatchObject({
      watched: 2,
      changed: 1,
      travelled: 1,
      movers: ["li.course"],
    })
  })

  test("counts a fade with a fixed box as changed, not travelled", () => {
    const fade = [0, 0.25, 0.5, 0.75, 1].map((opacity) => entry({ opacity }))
    expect(modeOf(snapshotsOf(["div#fade"], [fade]))).toMatchObject({ changed: 1, travelled: 0, movers: [] })
  })

  test("counts an element that is not shown in the last snapshot as hidden, whatever came before", () => {
    const gone = [entry(), entry(), entry({ shown: false })]
    const never = [entry({ shown: false }), entry({ shown: false }), entry({ shown: false })]
    const back = [entry({ shown: false }), entry({ shown: false }), entry()]
    expect(modeOf(snapshotsOf(["a", "b", "c"], [gone, never, back]))).toMatchObject({ watched: 3, hidden: 2 })
  })

  test("describes five movers at most, in document order", () => {
    const names = ["a.one", "a.two", "a.three", "a.four", "a.five", "a.six", "a.seven"]
    const rise = [0, 6, 12, 18].map((y) => entry({ y }))
    const result = modeOf(
      snapshotsOf(
        names,
        names.map(() => rise),
      ),
    )
    expect(result.travelled).toBe(7)
    expect(result.movers).toEqual(names.slice(0, 5))
  })

  test("counts nothing for no snapshot", () => {
    expect(modeOf([])).toEqual({ watched: 0, changed: 0, travelled: 0, hidden: 0, movers: [] })
  })
})

describe("motionOf", () => {
  test("is not run when there is no browser", async () => {
    expect(await motionOf(undefined, ".", "index.html", { within: "#a", trigger: "enter" })).toEqual({
      notRun: "the browser did not open",
    })
  })

  test("refuses a trigger it does not know", async () => {
    await expect(motionOf({}, ".", "index.html", { within: "#a", trigger: "hover" })).rejects.toThrow("not a trigger")
  })

  test("probes the modes in order", () => {
    expect(MODES).toEqual(["motion", "reduced", "plain"])
  })
})
