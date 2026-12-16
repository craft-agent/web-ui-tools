import { describe, expect, test } from "bun:test"
import {
  CLASS,
  GESTURE_DISTANCE,
  HEIGHTS,
  INPUT,
  KEY_PRESSES,
  MIN_MOVE,
  REST_FRAMES,
  REST_MAX_FRAMES,
  TAG,
  classOf,
  inputsOf,
  isShrunk,
  openWithRetry,
  restedAt,
  tagOf,
  tryInputs,
} from "./measure-overflow-oracle.mjs"

/** What the loop of inputs is given: the page moves to the next position of `positions` after the input of that number. */
function pageWith(positions) {
  const sent = []
  return {
    sent,
    send: async (input) => {
      sent.push(input)
    },
    position: async () => positions[Math.min(sent.length, positions.length) - 1],
  }
}

describe("inputsOf", () => {
  test("in a window: five presses of each arrow key, then the wheel at three heights each way", () => {
    const inputs = inputsOf({ width: 1440, height: 900, touch: false })
    expect(inputs).toHaveLength(2 * KEY_PRESSES + 6)
    expect(inputs.slice(0, KEY_PRESSES).map((one) => [one.input, one.direction])).toEqual(
      Array(KEY_PRESSES).fill([INPUT.keys, "right"]),
    )
    expect(inputs.slice(KEY_PRESSES, 2 * KEY_PRESSES).map((one) => [one.input, one.direction])).toEqual(
      Array(KEY_PRESSES).fill([INPUT.keys, "left"]),
    )
    expect(inputs.slice(2 * KEY_PRESSES).map((one) => [one.input, one.at, one.direction, one.x, one.y])).toEqual([
      [INPUT.wheel, 0, "right", 720, 150],
      [INPUT.wheel, 1, "right", 720, 450],
      [INPUT.wheel, 2, "right", 720, 750],
      [INPUT.wheel, 0, "left", 720, 150],
      [INPUT.wheel, 1, "left", 720, 450],
      [INPUT.wheel, 2, "left", 720, 750],
    ])
    expect(inputs[0]).toMatchObject({ at: null, x: null, y: null })
  })

  test("at a touch viewport: a swipe at three heights each way, and no keys", () => {
    const inputs = inputsOf({ width: 375, height: 812, touch: true })
    expect(inputs.map((one) => [one.input, one.at, one.direction, one.x, one.y])).toEqual([
      [INPUT.swipe, 0, "right", 188, 135],
      [INPUT.swipe, 1, "right", 188, 406],
      [INPUT.swipe, 2, "right", 188, 677],
      [INPUT.swipe, 0, "left", 188, 135],
      [INPUT.swipe, 1, "left", 188, 406],
      [INPUT.swipe, 2, "left", 188, 677],
    ])
  })

  test("the heights are a sixth, a half and five sixths of the view, and a gesture stays inside it", () => {
    expect(HEIGHTS).toEqual([1 / 6, 1 / 2, 5 / 6])
    const [swipe] = inputsOf({ width: 375, height: 812, touch: true })
    expect(swipe.x - GESTURE_DISTANCE).toBeGreaterThanOrEqual(0)
  })
})

describe("restedAt", () => {
  /** A `read` that gives the values in turn, the last one for ever, and counts its reads. */
  const reading = (values) => {
    let at = 0
    const read = async () => values[Math.min(at++, values.length - 1)]
    return { read, reads: () => at }
  }

  test("is at rest at once when the position is the same for the frames asked", async () => {
    const source = reading([7])
    expect(await restedAt({ read: source.read })).toBe(7)
    expect(source.reads()).toBe(REST_FRAMES)
  })

  test("waits until the position has been the same for the frames asked, and gives it", async () => {
    const source = reading([0, 40, 90, 120, 120, 120, 120, 999])
    expect(await restedAt({ read: source.read, same: 4 })).toBe(120)
    expect(source.reads()).toBe(7)
  })

  test("a position that goes back and forth does not rest, and the last one read is given at the bound", async () => {
    const source = reading(Array.from({ length: 50 }, (_one, at) => (at % 2 === 0 ? 1 : 2)))
    expect(await restedAt({ read: source.read, same: 3, max: 10 })).toBe(2)
    expect(source.reads()).toBe(10)
  })

  test("rests by default after REST_FRAMES frames and is bounded by REST_MAX_FRAMES", async () => {
    const moving = reading(Array.from({ length: REST_MAX_FRAMES * 2 }, (_one, at) => at))
    expect(await restedAt({ read: moving.read })).toBe(REST_MAX_FRAMES - 1)
    expect(moving.reads()).toBe(REST_MAX_FRAMES)
  })
})

describe("tryInputs", () => {
  const inputs = Array.from({ length: 6 }, (_one, at) => ({ input: INPUT.keys, at: null, direction: "right", id: at }))

  /** Tries the six inputs on a page made by `pageWith`, from the position `start`. */
  const tryOn = (page, start = 0) => tryInputs({ inputs, send: page.send, position: page.position, start })

  test("stops at the first input, when it moves the page", async () => {
    const page = pageWith([30])
    const result = await tryOn(page)
    expect(result).toEqual({ tried: [{ input: INPUT.keys, at: null, direction: "right", moved: 30 }], moved: true })
    expect(page.sent.map((one) => one.id)).toEqual([0])
  })

  test("stops at the fifth, and compares each position with the one before the input", async () => {
    const page = pageWith([0, 0.4, 0.4, 0.4, -12.5])
    const result = await tryOn(page)
    expect(result.moved).toBe(true)
    expect(result.tried.map((one) => one.moved)).toEqual([0, 0.4, 0, 0, -12.9])
    expect(page.sent).toHaveLength(5)
  })

  test("a move of less than a pixel is no move, and one of a pixel is", async () => {
    const small = pageWith(Array(6).fill(MIN_MOVE - 0.01))
    expect((await tryOn(small)).moved).toBe(false)
    const exact = pageWith([MIN_MOVE])
    expect((await tryOn(exact)).moved).toBe(true)
  })

  test("a page that starts away from the left edge is compared with where it started", async () => {
    const page = pageWith([200, 200.5])
    const result = await tryOn(page, 200)
    expect(result.tried.map((one) => one.moved)).toEqual([0, 0.5, 0, 0, 0, 0])
  })

  test("none moves it: every input is tried, in order, and the page did not move", async () => {
    const page = pageWith([0])
    const result = await tryOn(page)
    expect(result.moved).toBe(false)
    expect(result.tried).toHaveLength(6)
    expect(page.sent.map((one) => one.id)).toEqual([0, 1, 2, 3, 4, 5])
  })

  test("sends an input and reads the position once it is done, one input at a time", async () => {
    const events = []
    await tryInputs({
      inputs: inputs.slice(0, 2),
      send: async (one) => events.push(`send ${one.id}`),
      position: async () => (events.push("position"), 0),
      start: 0,
    })
    expect(events).toEqual(["send 0", "position", "send 1", "position"])
  })
})

describe("classOf", () => {
  test("scrolls when an input moved the page, whatever the script reached", () => {
    expect(classOf(true, null)).toBe(CLASS.scrolls)
    expect(classOf(true, [-5, 500])).toBe(CLASS.scrolls)
  })

  test("cut when no input moved it and the script moved it a pixel or more, to either side", () => {
    expect(classOf(false, [0, 425])).toBe(CLASS.cut)
    expect(classOf(false, [-300, 0])).toBe(CLASS.cut)
    expect(classOf(false, [0, MIN_MOVE])).toBe(CLASS.cut)
  })

  test("fits when no input moved it and the script could not, or moved it by less than a pixel", () => {
    expect(classOf(false, [0, 0])).toBe(CLASS.fits)
    expect(classOf(false, [-0.4, 0.99])).toBe(CLASS.fits)
  })
})

describe("tagOf", () => {
  test("none for a page with no tag, device-width when the content sets the width to the device's and no scale", () => {
    expect(tagOf(null)).toBe(TAG.none)
    expect(tagOf("width=device-width")).toBe(TAG.deviceWidth)
    expect(tagOf("Width = Device-Width; user-scalable=no")).toBe(TAG.deviceWidth)
  })

  test("the scaled kind when the content also sets the initial scale to 1, in any order and with zeros after the point", () => {
    expect(tagOf("width=device-width, initial-scale=1")).toBe(TAG.scaled)
    expect(tagOf("initial-scale=1,width=device-width")).toBe(TAG.scaled)
    expect(tagOf("width=device-width, initial-scale=1.0")).toBe(TAG.scaled)
    expect(tagOf("width=device-width, Initial-Scale = 1, shrink-to-fit=no")).toBe(TAG.scaled)
  })

  test("other for a tag that sets another width, another initial scale, no width, or has no content", () => {
    expect(tagOf("width=980")).toBe(TAG.other)
    expect(tagOf("initial-scale=1")).toBe(TAG.other)
    expect(tagOf("")).toBe(TAG.other)
    expect(tagOf("min-width=device-width")).toBe(TAG.other)
    expect(tagOf("width=device-widths")).toBe(TAG.other)
    expect(tagOf("width=device-width, initial-scale=1.5")).toBe(TAG.other)
    expect(tagOf("width=device-width, initial-scale=10")).toBe(TAG.other)
    expect(tagOf("width=device-width, initial-scale=0.5")).toBe(TAG.other)
  })
})

describe("openWithRetry", () => {
  const network = (name = "net::ERR_INVALID_HTTP_RESPONSE") => new Error(`page.goto: ${name} at http://localhost/`)

  /** An `open` that does what `steps` say, one for each call: an error to throw, or a value to give. */
  function opening(...steps) {
    const calls = []
    const open = async () => {
      const step = steps[calls.length]
      calls.push(step)
      if (step instanceof Error) throw step
      return step
    }
    return { open, calls }
  }

  test("opens once, and has not retried, when the first try works", async () => {
    const source = opening("page")
    expect(await openWithRetry(source.open)).toEqual({ value: "page", retried: false })
    expect(source.calls).toHaveLength(1)
  })

  test("tries once more after an error of the network, and says so", async () => {
    const source = opening(network(), "page")
    expect(await openWithRetry(source.open)).toEqual({ value: "page", retried: true })
    expect(source.calls).toHaveLength(2)
  })

  test("a second error of the network is thrown, with the second error's message and retried set", async () => {
    const second = network("net::ERR_CONNECTION_RESET")
    const source = opening(network(), second)
    const caught = await openWithRetry(source.open).catch((error) => error)
    expect(caught).toBe(second)
    expect(caught.retried).toBe(true)
    expect(source.calls).toHaveLength(2)
  })

  test("a second try that fails for another reason is thrown too, as retried", async () => {
    const other = new Error("page.goto: Timeout 30000ms exceeded")
    const caught = await openWithRetry(opening(network(), other).open).catch((error) => error)
    expect(caught).toBe(other)
    expect(caught.retried).toBe(true)
  })

  test("any other error is thrown at once, without a second try and not marked as retried", async () => {
    const source = opening(new Error("page.goto: Timeout 30000ms exceeded"), "page")
    const caught = await openWithRetry(source.open).catch((error) => error)
    expect(caught.message).toContain("Timeout")
    expect(caught.retried).toBeUndefined()
    expect(source.calls).toHaveLength(1)
  })
})

describe("isShrunk", () => {
  test("at a touch viewport, a scale under 1 is shrunk", () => {
    expect(isShrunk(true, 0.34)).toBe(true)
    expect(isShrunk(true, 1)).toBe(false)
  })

  test("in a window, never", () => {
    expect(isShrunk(false, 0.34)).toBe(false)
  })
})
