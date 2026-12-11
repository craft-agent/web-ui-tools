import { describe, expect, test } from "bun:test"
import {
  GRID_TOLERANCE,
  INPUT_KINDS,
  cadenceVerdict,
  conformanceVerdict,
  gesturesVerdict,
  gridOf,
  identityVerdict,
  landingVerdict,
  parseFramehash,
  periodOf,
  pngSize,
  rasterVerdict,
  requestsVerdict,
  resumeVerdict,
  timelineOf,
  unchangedVerdict,
  warmVerdict,
} from "./check-capture-ledger.mjs"

/** The period of a grid of 60 a second, in seconds. */
const PERIOD = 1 / 60
/** The time of the first frame of a take: the grid starts there, and not at zero. */
const START = 10

/** A verdict that passed, with what it notes when it notes something. */
function passed(note) {
  return note === undefined ? { passed: true, detail: "" } : { passed: true, detail: "", note }
}

/** A verdict that failed, with what it tells of. */
function failed(detail) {
  return { passed: false, detail }
}

/** The time of a slot of the grid; a fraction is a time between two slots. */
function timeOf(slot) {
  return START + slot * PERIOD
}

/** The slots 0 to 12 but those given: a take that dropped a frame at each of them. */
function slotsBut(...dropped) {
  return Array.from({ length: 13 }, (_, slot) => slot).filter((slot) => !dropped.includes(slot))
}

/** Frames of 1080x1920, one at each slot given. */
function framesAt(slots) {
  return slots.map((slot, index) => ({ index, time: timeOf(slot), width: 1080, height: 1920, hash: `frame-${index}` }))
}

/** The header of a PNG of a size, built by hand: the signature, the length and the type of `IHDR`, the size. */
function pngHeader(width, height) {
  const bytes = new Uint8Array(24)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, width)
  new DataView(bytes.buffer).setUint32(20, height)
  return bytes
}

/** An input by touch that moves `main` one screen of 640 further and settles before the next one starts. */
function input(index, fields = {}) {
  const times = { started: index, ended: index + 0.2, settled: index + 0.6, moving: index + 0.5 }
  return { index, kind: "touch", scroller: "main", ...times, before: (index - 1) * 640, after: index * 640, ...fields }
}

/** The two scrollers of the page. */
const scrollers = [
  { name: "main", axis: "y", snapType: "y mandatory", behavior: "auto", positions: [0, 640, 1280] },
  { name: "cards", axis: "x", snapType: "x mandatory", behavior: "auto", positions: [0, 515.977] },
]
/** The two images of the page, before the first one loaded. */
const images = [
  { src: "http://127.0.0.1:4010/art/card-3.svg?v=2", loading: "lazy", complete: false, naturalWidth: 0 },
  { src: "hero.png", loading: "eager", complete: true, naturalWidth: 800 },
]
/** An inspection of the page. */
const page = { url: "http://127.0.0.1:4010/", text: "9f2c", scrollers, images }

/** The page with one scroller or one image changed: the entry at `at` of the list gets the fields of `change`. */
function pageWith(list, at, change) {
  return { ...page, [list]: page[list].map((entry, index) => (index === at ? { ...entry, ...change } : entry)) }
}

/** What ffprobe tells of a file of one video stream, with the fields given in place of the stream's. */
function probe(fields = {}, others = []) {
  const video = { codec_type: "video", codec_name: "h264", width: 1080, height: 1920 }
  return { streams: [{ ...video, r_frame_rate: "30/1", nb_frames: "615", ...fields }, ...others], format: {} }
}

describe("the size of a PNG", () => {
  test("is read from its header, in a buffer and in a part of one", () => {
    expect(pngSize(pngHeader(1080, 1920))).toEqual({ width: 1080, height: 1920 })
    expect(pngSize(Buffer.from(pngHeader(360, 640)))).toEqual({ width: 360, height: 640 })
    const inside = new Uint8Array([1, 2, 3, ...pngHeader(3240, 5760), 4]).subarray(3)
    expect(pngSize(inside)).toEqual({ width: 3240, height: 5760 })
  })

  test("is nothing when the bytes are too short, bear no signature or begin with another chunk", () => {
    const but = (at, other) => Uint8Array.from(pngHeader(1080, 1920), (byte, index) => (index === at ? other : byte))
    for (const bytes of [pngHeader(1080, 1920).subarray(0, 23), new Uint8Array(0), but(0, 0xff), but(12, 0x74)])
      expect(pngSize(bytes)).toBeUndefined()
  })
})

describe("the verdict that every frame has the size of the take", () => {
  const size = { width: 1080, height: 1920 }

  test("passes when every frame has it, and notes how many", () => {
    expect(rasterVerdict(framesAt([0, 1, 2]), size)).toEqual(passed("3 frames of 1080x1920"))
  })

  test("fails any other size, each named with its count, and a take with no frame", () => {
    const small = { width: 360, height: 640 }
    const frames = framesAt(slotsBut()).map((frame, at) => (at % 6 === 0 ? { ...frame, ...small } : frame))
    expect(rasterVerdict(frames, size)).toEqual(failed("3 of 13 frames are 360x640"))
    frames[1] = { ...frames[1], height: 1918 }
    expect(rasterVerdict(frames, size)).toEqual(failed("3 of 13 frames are 360x640; 1 of 13 frames is 1080x1918"))
    expect(rasterVerdict([], size)).toEqual(failed("no frame was received"))
  })
})

describe("the period of a take", () => {
  test("is the median interval between consecutive frames, and nothing with fewer than two frames", () => {
    expect(periodOf([0, 2, 4, 9].map((time) => ({ time })))).toBe(2)
    expect(periodOf([0, 1, 4].map((time) => ({ time })))).toBe(2)
    expect(periodOf(framesAt([0, 1, 2, 3, 9]))).toBeCloseTo(PERIOD, 9)
    for (const frames of [[], framesAt([0])]) expect(periodOf(frames)).toBeUndefined()
  })
})

describe("the grid of a take", () => {
  test("starts at the first frame, and gives each frame its slot", () => {
    expect(gridOf(framesAt([0, 1, 2, 4, 12]), PERIOD)).toEqual({ slots: [0, 1, 2, 4, 12], offGrid: [], shared: [] })
    expect(gridOf([], PERIOD)).toEqual({ slots: [], offGrid: [], shared: [] })
  })

  test("lists the frames further off their slot than the tolerance, and the slots that hold two", () => {
    expect(GRID_TOLERANCE).toBe(0.25)
    expect(gridOf(framesAt([0, 1, 2.2, 3, 3.8]), PERIOD).offGrid).toEqual([])
    expect(gridOf(framesAt([0, 1, 2.3, 3, 4.5, 6.7]), PERIOD).offGrid).toEqual([2, 4, 5])
    const crowded = gridOf(framesAt([0, 5, 5.1, 4.9, 1, 1.1]), PERIOD)
    expect(crowded).toEqual({ slots: [0, 5, 5, 5, 1, 1], offGrid: [], shared: [1, 5] })
  })
})

describe("the timeline of a take", () => {
  const windows = [{ name: "snap 1", from: 2, to: 6 }]

  test("takes every second slot of a grid of 60 a second, and owes a frame only inside a window", () => {
    const missing = [{ slot: 4, window: "snap 1" }]
    expect(timelineOf(slotsBut(4, 10), 2, windows)).toEqual({ picks: [0, 2, 3, 5, 7, 8, 10], missing, repeated: 2 })
    expect(timelineOf(slotsBut(3), 2, windows)).toEqual({ picks: [0, 2, 3, 5, 7, 9, 11], missing: [], repeated: 0 })
    expect(timelineOf(slotsBut(3), 1, windows).missing).toEqual([{ slot: 3, window: "snap 1" }])
  })

  test("shows the last frame that came through a still, and the first frame of a shared slot", () => {
    // The frame of slot 1 is on no slot the take shows, and it is what the page showed until slot 7.
    expect(timelineOf([0, 1, 7, 8], 2, [])).toEqual({ picks: [0, 1, 1, 1, 3], missing: [], repeated: 3 })
    expect(timelineOf([0, 2, 3, 3, 9], 2, []).picks).toEqual([0, 1, 3, 3, 3])
    expect(timelineOf([0, 1, 1, 2], 1, []).picks).toEqual([0, 1, 3])
    expect(timelineOf([], 2, windows)).toEqual({ picks: [], missing: [], repeated: 0 })
  })

  test("throws for a step that is no whole number of 1 or more", () => {
    for (const step of [0, -2, 1.5, Number.NaN, undefined]) {
      const taken = () => timelineOf([0, 1, 2], step, windows)
      expect(taken).toThrow(RangeError)
      expect(taken).toThrow("The step is a whole number of 1 or more.")
    }
  })
})

describe("the verdict that the frames keep the cadence of the take", () => {
  const windows = [{ name: "snap 1", from: timeOf(2), to: timeOf(6) }]
  const verdict = (slots, moved = windows) => cadenceVerdict(framesAt(slots), PERIOD, 2, moved)

  test("passes frames on the grid, and one that is missing outside every window as one repeated", () => {
    const whole = "13 frames on a grid of 16.7 ms; 7 of 7 frames of the take at 33.3 ms, 0 repeated"
    expect(verdict(slotsBut())).toEqual(passed(whole))
    const still = "12 frames on a grid of 16.7 ms; 6 of 7 frames of the take at 33.3 ms, 1 repeated"
    expect(verdict(slotsBut(10))).toEqual(passed(still))
  })

  test("fails a frame that is missing inside a window, and names the window, how many and the first slot", () => {
    const detail = "snap 1 has no frame in 2 slots of the take; the first is slot 4"
    expect(verdict(slotsBut(4, 6, 10))).toEqual(failed(detail))
    const wide = [...windows, { name: "snap 2", from: timeOf(8), to: timeOf(12) }]
    const both = `${detail}; snap 2 has no frame in 1 slot of the take; the first is slot 10`
    expect(verdict(slotsBut(4, 6, 10), wide)).toEqual(failed(both))
  })

  test("fails frames that drift off the grid by half a period, then a slot that holds two frames", () => {
    const off = "2 frames are off the grid of 16.7 ms; the first is frame 3, by 8.3 ms"
    expect(verdict([0, 1, 2, 3.5, 4, 5.5, 6])).toEqual(failed(off))
    expect(verdict([0, 1, 2.4]).detail).toBe("1 frame is off the grid of 16.7 ms; the first is frame 2, by 6.7 ms")
    expect(verdict([0, 1, 1.1, 2])).toEqual(failed("1 slot of the grid holds more than one frame; the first is slot 1"))
  })

  test("fails fewer than two frames, and a period of zero", () => {
    expect(verdict([0])).toEqual(failed("fewer than two frames were received"))
    expect(cadenceVerdict([], undefined, 2, [])).toEqual(failed("fewer than two frames were received"))
    expect(cadenceVerdict(framesAt([0, 1]), 0, 2, [])).toEqual(failed("the frames have no period above zero"))
  })

  test("fails a step that is no whole number of 1 or more, and lays no take on the grid", () => {
    const detail = "the take is no whole share of the grid"
    for (const step of [0, -2, 1.5, Number.NaN, undefined])
      expect(cadenceVerdict(framesAt(slotsBut()), PERIOD, step, windows)).toEqual(failed(detail))
    expect(cadenceVerdict(framesAt([0]), PERIOD, 0, windows)).toEqual(failed("fewer than two frames were received"))
  })
})

describe("the verdict that the frames come again after each input", () => {
  /** The longest wait a take allows, in seconds: 18 slots of the grid. */
  const limit = 0.3
  /** An input that started and settled at the times of two slots, and was read one slot before it settled. */
  const moved = (index, started, settled) => {
    const times = { started: timeOf(started), ended: timeOf(started), settled: timeOf(settled) }
    return input(index, { ...times, moving: timeOf(settled - 1) })
  }
  /** The slots from one to another, both included. */
  const run = (from, to) => Array.from({ length: to - from + 1 }, (_, at) => from + at)
  const inputs = [moved(3, 0, 10), moved(4, 40, 50)]
  const verdict = (slots, made = inputs) => resumeVerdict(framesAt(slots), made, limit)

  test("passes a wait under the limit after each input, and notes the longest with its input", () => {
    const note = "the longest wait after an input is 266.7 ms, after input 3"
    expect(verdict([...run(0, 10), ...run(26, 50), ...run(52, 60)])).toEqual(passed(note))
    expect(verdict(run(0, 60))).toEqual(passed("the longest wait after an input is 16.7 ms, after input 3"))
  })

  test("fails a wait above the limit, measured from the last frame before the input settled", () => {
    const both = "after input 3 no frame came for 316.7 ms; after input 4 no frame came for 333.3 ms"
    expect(verdict([...run(0, 10), ...run(29, 50), ...run(70, 80)])).toEqual(failed(both))
    expect(verdict([...run(0, 6), ...run(26, 60)])).toEqual(failed("after input 3 no frame came for 333.3 ms"))
  })

  test("takes the frames of an input up to the start of the next, and of the last input up to the last frame", () => {
    expect(verdict([...run(0, 10), 40, ...run(45, 60)])).toEqual(failed("after input 3 no frame came for 500.0 ms"))
    expect(verdict([...run(0, 50), ...run(80, 90)])).toEqual(failed("after input 4 no frame came for 500.0 ms"))
    const slow = [moved(3, 0, 10), moved(4, 40, 70)]
    const note = "the longest wait after an input is 16.7 ms, after input 3"
    expect(verdict([...run(0, 40), ...run(65, 80)], slow)).toEqual(passed(note))
  })

  test("fails an input that no frame follows before the next one starts, or at all for the last", () => {
    expect(verdict([...run(0, 10), ...run(41, 60)])).toEqual(failed("no frame came after input 3"))
    expect(verdict(run(0, 50))).toEqual(failed("no frame came after input 4"))
    const neither = "no frame came after input 3; no frame came after input 4"
    for (const slots of [run(0, 10), []]) expect(verdict(slots)).toEqual(failed(neither))
  })

  test("counts the wait from the last frame to the end of the take for the last input, when the end is given", () => {
    const until = (slot, slots = run(0, 60)) => resumeVerdict(framesAt(slots), inputs, limit, timeOf(slot))
    expect(until(90)).toEqual(failed("after input 4 no frame came for 500.0 ms"))
    expect(until(70)).toEqual(passed("the longest wait after an input is 166.7 ms, after input 4"))
    expect(verdict(run(0, 60))).toEqual(passed("the longest wait after an input is 16.7 ms, after input 3"))
    expect(until(52, run(0, 50))).toEqual(failed("no frame came after input 4"))
    expect(until(90, [...run(0, 10), ...run(41, 89)])).toEqual(failed("no frame came after input 3"))
  })

  test("passes a take with no input", () => {
    for (const slots of [run(0, 60), []]) expect(verdict(slots, [])).toEqual(passed("no input"))
  })
})

describe("the verdict that every input lands on a measured position", () => {
  const verdict = (inputs, scale = 1, inspected = scrollers) => landingVerdict(inputs, inspected, scale)

  test("passes an offset the page rounded to a device pixel, at a scale of one and of three", () => {
    const inputs = [input(1), input(2, { scroller: "cards", before: 0, after: 516 })]
    for (const scale of [1, 3]) expect(verdict(inputs, scale)).toEqual(passed("2 inputs, each on a measured position"))
  })

  test("fails an input that settles on no position, and takes less for one at a higher scale", () => {
    const detail = "input 4 left main at 431, on none of 0, 640, 1280"
    for (const scale of [1, 3]) expect(verdict([input(4, { after: 431 })], scale)).toEqual(failed(detail))
    expect(verdict([input(1, { after: 640.3 })], 1).passed).toBe(true)
    expect(verdict([input(1, { after: 640.3 })], 3).passed).toBe(false)
    const long = [{ ...scrollers[0], positions: [0, 100, 200, 300, 400, 500, 600, 700] }]
    const listed = "input 1 left main at 50, on none of 0, 100, 200, 300, 400, 500, …"
    expect(verdict([input(1, { after: 50 })], 1, long)).toEqual(failed(listed))
  })

  test("fails an input that moved nothing, and one aimed at a scroller that was not inspected", () => {
    const inputs = [input(7, { before: 640, after: 640 }), input(8, { scroller: "nav" })]
    expect(verdict(inputs)).toEqual(failed("input 7 moved nothing; input 8 names nav, which was not inspected"))
  })
})

describe("the verdict that the inputs are those of the plan", () => {
  const plan = [
    { scroller: "main", kind: "touch", count: 2 },
    { scroller: "cards", kind: "wheel", count: 1 },
  ]
  const byWheel = { scroller: "cards", kind: "wheel" }

  test("passes when the inputs equal the plan, each after the one before it settled", () => {
    expect(INPUT_KINDS).toEqual(["touch", "wheel"])
    expect(gesturesVerdict([input(1), input(2), input(3, byWheel)], plan)).toEqual(passed())
    expect(gesturesVerdict([], [])).toEqual(passed())
  })

  test("fails an input too few, too many or outside the plan, and names each", () => {
    expect(gesturesVerdict([input(1), input(2, byWheel)], plan)).toEqual(failed("main by touch: 1 of 2"))
    const three = [input(1), input(2), input(3)]
    expect(gesturesVerdict(three, plan)).toEqual(failed("main by touch: 3 of 2; cards by wheel: 0 of 1"))
    const outside = [input(1), input(2), input(3, byWheel), input(4, { kind: "wheel" })]
    expect(gesturesVerdict(outside, plan)).toEqual(failed("main by wheel: 1 not in the plan"))
  })

  test("fails a kind that is none of the kinds, and an input that started before the last had settled", () => {
    const byPen = [{ scroller: "main", kind: "pen", count: 1 }]
    const unknown = 'the kind "pen" is none of touch, wheel'
    expect(gesturesVerdict([input(1, { kind: "pen" })], byPen)).toEqual(failed(unknown))
    const early = [input(1), input(2, { settled: 3.2 }), input(3, byWheel)]
    expect(gesturesVerdict(early, plan)).toEqual(failed("input 3 started before input 2 had settled"))
  })
})

describe("the verdict that the page is the one that was inspected", () => {
  const differs = (list, change, at = 0) => unchangedVerdict(page, pageWith(list, at, change)).detail

  test("passes two inspections that differ only in what has loaded", () => {
    expect(differs("images", { complete: true, naturalWidth: 300 })).toBe("")
    expect(unchangedVerdict(page, { ...page })).toEqual(passed())
  })

  test("names the address, the text and what differs of a scroller or an image", () => {
    expect(differs("scrollers", { snapType: "none" })).toBe("the scroll-snap-type of main: y mandatory, then none")
    expect(differs("scrollers", { behavior: "smooth" })).toBe("the scroll-behavior of main: auto, then smooth")
    expect(differs("scrollers", { axis: "x" })).toBe("the axis of main: y, then x")
    expect(differs("scrollers", { positions: [0, 516] }, 1)).toBe("the positions of cards")
    expect(differs("images", { loading: "eager" })).toBe("the loading of card-3.svg: lazy, then eager")
    expect(differs("images", { src: "hero-2.png" }, 1)).toBe("the source of image 2: hero.png, then hero-2.png")
    const other = { ...pageWith("scrollers", 1, { positions: [0] }), url: `${page.url}two`, text: "07aa" }
    expect(unchangedVerdict(page, other)).toEqual(failed("the address; the text; the positions of cards"))
  })

  test("names an image or a scroller that came or went", () => {
    const fewer = { ...page, scrollers: [scrollers[0]], images: [images[0]] }
    const detail = "the number of images: 2, then 1; the scrollers: main, cards, then main"
    expect(unchangedVerdict(page, fewer)).toEqual(failed(detail))
  })
})

describe("the verdict that the images are loaded", () => {
  const loaded = (src) => ({ src, loading: "lazy", complete: true, naturalWidth: 300 })

  test("passes a page with no image, and one whose images are all loaded", () => {
    expect(warmVerdict([])).toEqual(passed("no image to load"))
    expect(warmVerdict([loaded("a.svg"), loaded("b.svg")])).toEqual(passed("2 images loaded"))
  })

  test("fails an image that is not complete or has no width, and names five at most", () => {
    const broken = { ...loaded("c.svg"), naturalWidth: 0 }
    expect(warmVerdict([images[0], loaded("b.svg"), broken])).toEqual(failed("not loaded: card-3.svg, c.svg"))
    const many = Array.from({ length: 7 }, (_, at) => ({ ...loaded(`${at + 1}.svg`), complete: false }))
    expect(warmVerdict(many)).toEqual(failed("not loaded: 1.svg, 2.svg, 3.svg, 4.svg, 5.svg and 2 more"))
  })
})

describe("the verdict that every request went where the take may go", () => {
  const origin = "http://127.0.0.1:4010"
  const allowed = { origins: [origin], methods: ["GET"] }
  const get = (url) => ({ url, method: "GET" })

  test("passes requests to an allowed origin, and counts no address that holds its own content", () => {
    const own = [get("data:image/png;base64,AAAA"), get(`blob:${origin}/1`)]
    expect(requestsVerdict([get(`${origin}/`), get(`${origin}/a.svg`), ...own], allowed)).toEqual(
      passed(`2 requests, all GET to ${origin}`),
    )
    expect(requestsVerdict(own, allowed)).toEqual(passed("no request"))
    const wide = { origins: [origin, "http://localhost:4010"], methods: ["GET", "HEAD"] }
    const several = [get(`${origin}/`), { url: "http://localhost:4010/a", method: "HEAD" }]
    const note = `2 requests, all GET, HEAD to ${origin}, http://localhost:4010`
    expect(requestsVerdict(several, wide)).toEqual(passed(note))
  })

  test("fails another origin, another method and an address that does not parse, each named once", () => {
    const outside = ["https://outside.test/a.js", "https://outside.test/b.js", "//no scheme"].map((url) => get(url))
    const requests = [get(`${origin}/`), { url: `${origin}/log`, method: "POST" }, ...outside]
    const detail = `POST to ${origin}; GET to https://outside.test; GET to an address that does not parse`
    expect(requestsVerdict(requests, allowed)).toEqual(failed(detail))
  })
})

describe("the hashes of a framehash", () => {
  test("are the last field of each line that is neither empty nor a comment", () => {
    const text = [
      "#format: frame checksums",
      "#hash: SHA256",
      "#stream#, dts,        pts, duration,     size, hash",
      "0,          0,          0,        1,  6220800, 4a5b",
      "0,          1,          1,        1,  6220800, 9c0d  ",
      "",
    ]
    expect(parseFramehash(text.join("\n"))).toEqual(["4a5b", "9c0d"])
    expect(parseFramehash(text.join("\r\n"))).toEqual(["4a5b", "9c0d"])
    expect(parseFramehash("#format: frame checksums\n")).toEqual([])
  })
})

describe("the verdict that a file decodes to the frames of its parts", () => {
  const parts = [
    { name: "intro", hashes: ["a", "b"] },
    { name: "body", hashes: ["c", "d"] },
  ]

  test("passes when the file holds the frames of its parts, one after another", () => {
    expect(identityVerdict(parts, ["a", "b", "c", "d"])).toEqual(passed("4 decoded frames, each equal to its part's"))
  })

  test("fails another count, another frame and a file with no frame", () => {
    expect(identityVerdict(parts, ["a", "b", "c"])).toEqual(failed("the file has 3 frames, its parts 4"))
    expect(identityVerdict(parts, ["a", "b", "x", "y"])).toEqual(failed("frame 2 of the file is not frame 0 of body"))
    expect(identityVerdict([], [])).toEqual(failed("the file has no frame"))
  })
})

describe("the verdict that a file is what the take wanted", () => {
  const wanted = { width: 1080, height: 1920, rate: 30, frames: 615, audio: false }
  const sound = { codec_type: "audio", codec_name: "aac" }
  const detail = (fields, others) => conformanceVerdict(probe(fields, others), wanted).detail

  test("passes one video stream of the size, the rate and the count, and notes them", () => {
    const note = "h264 1080x1920, 30 frames a second, 615 frames"
    expect(conformanceVerdict(probe(), wanted)).toEqual(passed(`${note}, no audio`))
    expect(conformanceVerdict(probe({}, [sound]), { ...wanted, audio: true })).toEqual(passed(`${note}, audio`))
    expect(conformanceVerdict(probe({ nb_read_frames: "615", nb_frames: "600" }), wanted).passed).toBe(true)
    expect(conformanceVerdict(probe({ r_frame_rate: "30000/1001" }), wanted).passed).toBe(true)
  })

  test("fails another size, rate or count, and names each", () => {
    expect(detail({ width: 720, height: 1280 })).toBe("the size is 720x1280, not 1080x1920")
    expect(detail({ r_frame_rate: "60/1" })).toBe("the rate is 60/1, not 30 frames a second")
    expect(detail({ r_frame_rate: undefined })).toBe("the rate is unknown, not 30 frames a second")
    expect(detail({ nb_frames: undefined })).toBe("the file has an unknown number of frames, not 615")
    const both = "the rate is 0/0, not 30 frames a second; the file has 614 frames, not 615"
    expect(detail({ nb_frames: "614", r_frame_rate: "0/0" })).toBe(both)
  })

  test("fails a file with no video stream or with two, and audio that is there or not against what was wanted", () => {
    expect(conformanceVerdict({ streams: [sound] }, wanted)).toEqual(failed("the file has 0 video streams"))
    expect(detail({}, [probe().streams[0]])).toBe("the file has 2 video streams")
    expect(detail({}, [sound])).toBe("the file has 1 audio stream")
    expect(conformanceVerdict(probe(), { ...wanted, audio: true })).toEqual(failed("the file has no audio"))
  })

  test("holds the stream to the marks that were wanted, and names one that differs or is not there", () => {
    const marks = { color_range: "tv", color_primaries: "bt709" }
    const marked = (fields) => conformanceVerdict(probe(fields), { ...wanted, marks })
    expect(marked({ color_range: "tv", color_primaries: "bt709" }).passed).toBe(true)
    expect(marked({ color_range: "tv", color_primaries: "unknown" })).toEqual(
      failed("color_primaries is unknown, not bt709"),
    )
    expect(marked({ color_primaries: "bt709" })).toEqual(failed("color_range is not there, not tv"))
  })
})
