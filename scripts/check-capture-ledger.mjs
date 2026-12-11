/** The parts of `check-capture.mjs` that need no browser: what the ledgers of a take hold, and the verdicts on them. */

/**
 * The ledgers of a take, as plain objects. A time is in seconds on the clock of the take: the browser's frame
 * timestamps in a real-time take, the clock the script holds in a take on a frame clock.
 *
 * @typedef {{ index: number, time: number, width: number, height: number, hash: string }} Frame
 *   A frame as it was received. `hash` is the SHA-256 of the image's bytes, in hex.
 * @typedef {{ index: number, kind: "touch" | "wheel", scroller: string, started: number, ended: number,
 *   settled: number, moving: number, before: number, after: number }} Input
 *   An input as it was dispatched, aimed at the scroller named `scroller`: `started` at its first event, `ended`
 *   at its last, `settled` when the offset was last seen to change. `moving` is the time of the read before the
 *   one that saw that last change, and `ended` when no change was seen: the offset changed after that read, so the
 *   page still moved after it. `before` and `after` are that scroller's offset in CSS pixels, before the input and
 *   once settled.
 * @typedef {{ name: string, axis: "x" | "y", snapType: string, behavior: string, positions: number[] }} Scroller
 *   A scroller as it was inspected, read-only: its computed `scroll-snap-type` and `scroll-behavior`, and the
 *   offsets it can settle on, measured on the page, ascending.
 * @typedef {{ src: string, loading: string, complete: boolean, naturalWidth: number }} Image
 *   An image of the page as it was inspected.
 * @typedef {{ url: string, text: string, scrollers: Scroller[], images: Image[] }} Inspection
 *   An inspection of the page. `text` is a hash of the page's text.
 * @typedef {{ url: string, method: string }} Request
 *   A request the browser made.
 */

/** The share of a period a frame's time may be off its slot. */
export const GRID_TOLERANCE = 0.25
/** The kinds of input a take may dispatch. */
export const INPUT_KINDS = ["touch", "wheel"]
/** The eight bytes every PNG begins with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** The type of a PNG's first chunk, which holds its size: `IHDR`. */
const PNG_FIRST_CHUNK = [0x49, 0x48, 0x44, 0x52]
/** Where a PNG's header holds the type of its first chunk, its width and its height, and where the header ends. */
const PNG_AT = { type: 12, width: 16, height: 20, end: 24 }
/** How far, in device pixels, a reported offset may be from a position: the page rounds an offset to one. */
export const LANDING_REACH = 0.5
/** How many positions a detail lists before it stops. */
const POSITIONS_NAMED = 6
/** How many images a detail names before it counts the rest. */
const IMAGES_NAMED = 5
/** The share of the wanted rate a file's rate may be off. */
const RATE_TOLERANCE = 0.001
/** The schemes of an address that holds its own content: no request to anywhere. */
const SELF_CONTAINED = /^(data|blob):/i
/** The fields of a scroller that are compared as they are, each with the words a detail has for it. */
const SCROLLER_FIELDS = { axis: "axis", snapType: "scroll-snap-type", behavior: "scroll-behavior" }

/** A count with its noun, in the singular for one. */
export function count(number, noun) {
  return `${number} ${noun}${number === 1 ? "" : "s"}`
}

/** How often each value comes, in the order each was first met. */
function tally(values) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return counts
}

/** Seconds as milliseconds, to a tenth: a hundredth would tell two takes apart by the jitter of their clocks. */
export function milliseconds(seconds) {
  return (seconds * 1000).toFixed(1)
}

/** The name of the file an image's address ends with, or the address when it ends with none. */
function fileOf(src) {
  return src.split(/[?#]/)[0].split("/").pop() || src
}

/** The size a PNG's header gives, or nothing when the bytes are no PNG or too short. Takes a `Uint8Array`. */
export function pngSize(bytes) {
  const begins = (expected, from) => expected.every((byte, at) => bytes[from + at] === byte)
  if (bytes.length < PNG_AT.end || !begins(PNG_SIGNATURE, 0) || !begins(PNG_FIRST_CHUNK, PNG_AT.type)) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(PNG_AT.width), height: view.getUint32(PNG_AT.height) }
}

/** Whether every frame has the size that was wanted, `{ width, height }`, and there is one frame at least. */
export function rasterVerdict(frames, wanted) {
  if (frames.length === 0) return { passed: false, detail: "no frame was received" }
  const size = `${wanted.width}x${wanted.height}`
  const others = tally(frames.map(({ width, height }) => `${width}x${height}`).filter((other) => other !== size))
  if (others.size === 0) return { passed: true, detail: "", note: `${count(frames.length, "frame")} of ${size}` }
  const told = ([other, number]) => `${number} of ${frames.length} frames ${number === 1 ? "is" : "are"} ${other}`
  return { passed: false, detail: [...others].map(told).join("; ") }
}

/**
 * The median interval between consecutive frames, in seconds, or nothing with fewer than two frames. In a
 * real-time take this is the browser's own interval.
 */
export function periodOf(frames) {
  if (frames.length < 2) return undefined
  const intervals = frames.slice(1).map(({ time }, at) => time - frames[at].time)
  intervals.sort((one, other) => one - other)
  const middle = Math.floor(intervals.length / 2)
  return intervals.length % 2 === 1 ? intervals[middle] : (intervals[middle - 1] + intervals[middle]) / 2
}

/** The slot of a time on the grid of a period that starts at `first`. */
function slotOf(time, first, period) {
  return Math.round((time - first) / period)
}

/** Whether a number can be the step of a take: a whole number of slots, one at least. */
function isStep(step) {
  return Number.isInteger(step) && step >= 1
}

/**
 * Where the frames stand on the grid of a period that starts at the first frame's time. `slots[i]` is the slot of
 * frame `i`. `offGrid` lists, by `index`, the frames whose time is further than `GRID_TOLERANCE` of a period from
 * their slot's time. `shared` lists the slots that hold more than one frame, ascending.
 */
export function gridOf(frames, period) {
  const first = frames[0]?.time ?? 0
  const slots = frames.map(({ time }) => slotOf(time, first, period))
  const offGrid = frames
    .filter(({ time }, at) => Math.abs(time - first - slots[at] * period) > GRID_TOLERANCE * period)
    .map(({ index }) => index)
  const shared = [...tally(slots)].filter(([, number]) => number > 1).map(([slot]) => slot)
  return { slots, offGrid, shared: shared.sort((one, other) => one - other) }
}

/**
 * The frames a take shows when it takes every `step`-th slot of the grid, from slot 0 to the last frame's slot:
 * output frame `k` shows slot `k * step`. `picks[k]` is the position in `slots` of the frame it shows: the first
 * frame in that slot when there is one, else the last frame of any slot before it, since nothing came after that
 * frame and it is what the page still showed; `repeated` counts the slots with no frame of their own. `windows` lists `{ name, from, to }` in slots, both ends included, during which the
 * page moved, so that a frame is owed to every output slot inside one: `missing` lists `{ slot, window }`, the
 * window by its name, for each output slot inside a window that has no frame of its own. `step` must be a whole
 * number of 1 or more: any other throws a `RangeError`, since a step of zero never reaches the last slot.
 */
export function timelineOf(slots, step, windows) {
  if (!isStep(step)) throw new RangeError("The step is a whole number of 1 or more.")
  const held = new Map()
  for (const [at, slot] of slots.entries()) if (!held.has(slot)) held.set(slot, at)
  const last = slots.reduce((most, slot) => Math.max(most, slot), -1)
  // The frames in the order of their slots, and how many of them are on a slot before the one being shown.
  const inOrder = slots.map((_, at) => at).sort((one, other) => slots[one] - slots[other] || one - other)
  let before = 0
  const picks = []
  const missing = []
  let repeated = 0
  for (let slot = 0; slot <= last; slot += step) {
    while (before < inOrder.length && slots[inOrder[before]] < slot) before += 1
    picks.push(held.get(slot) ?? inOrder[before - 1])
    if (held.has(slot)) continue
    repeated += 1
    const window = windows.find(({ from, to }) => slot >= from && slot <= to)
    if (window !== undefined) missing.push({ slot, window: window.name })
  }
  return { picks, missing, repeated }
}

/**
 * Whether the frames keep the cadence of a take: there are two at least, each is on the grid of the period, no
 * slot holds two, and every output slot inside a window has a frame of its own. `windows` lists `{ name, from, to }`
 * in seconds on the frames' clock. The first of these that fails is the one told of. A period of zero fails too,
 * and so does a `step` that is no whole number of 1 or more: such a take is no whole share of the grid.
 */
export function cadenceVerdict(frames, period, step, windows) {
  if (frames.length < 2) return { passed: false, detail: "fewer than two frames were received" }
  if (!(period > 0)) return { passed: false, detail: "the frames have no period above zero" }
  if (!isStep(step)) return { passed: false, detail: "the take is no whole share of the grid" }
  const first = frames[0].time
  const grid = `grid of ${milliseconds(period)} ms`
  const { slots, offGrid, shared } = gridOf(frames, period)
  if (offGrid.length > 0) {
    const at = frames.findIndex(({ index }) => index === offGrid[0])
    const off = Math.abs(frames[at].time - first - slots[at] * period)
    const told = `${count(offGrid.length, "frame")} ${offGrid.length === 1 ? "is" : "are"} off the ${grid}`
    return { passed: false, detail: `${told}; the first is frame ${offGrid[0]}, by ${milliseconds(off)} ms` }
  }
  if (shared.length > 0) {
    const told = `${count(shared.length, "slot")} of the grid ${shared.length === 1 ? "holds" : "hold"}`
    return { passed: false, detail: `${told} more than one frame; the first is slot ${shared[0]}` }
  }
  const toSlot = (time) => slotOf(time, first, period)
  const inSlots = windows.map(({ name, from, to }) => ({ name, from: toSlot(from), to: toSlot(to) }))
  const { picks, missing, repeated } = timelineOf(slots, step, inSlots)
  if (missing.length > 0) {
    const told = [...tally(missing.map(({ window }) => window))].map(([name, number]) => {
      const { slot } = missing.find(({ window }) => window === name)
      return `${name} has no frame in ${count(number, "slot")} of the take; the first is slot ${slot}`
    })
    return { passed: false, detail: told.join("; ") }
  }
  const shown = `${picks.length - repeated} of ${count(picks.length, "frame")} of the take`
  const note = `${count(frames.length, "frame")} on a ${grid}; ${shown} at ${milliseconds(period * step)} ms`
  return { passed: true, detail: "", note: `${note}, ${repeated} repeated` }
}

/**
 * Whether the frames come again soon after each input, for a page that never rests, where a frame is owed all the
 * while. For each input, the last frame at or before the moment it settled is taken with every frame after it up
 * to the moment the next input started, or up to the last frame after the last input: no two of these in a row
 * may be further apart than `limit`, in seconds. An input that no frame follows in that time fails too. With `end`,
 * the moment the take stopped, the wait from the last frame to it counts for the last input as well, so that frames
 * which stop and never come again fail; without it the take is held only as far as its last frame. The frames are
 * in the order of their times. With no input it passes.
 */
export function resumeVerdict(frames, inputs, limit, end) {
  if (inputs.length === 0) return { passed: true, detail: "", note: "no input" }
  const waits = inputs.map(({ index, settled }, at) => {
    const next = inputs[at + 1]
    const until = next?.started ?? Infinity
    const before = frames.filter(({ time }) => time <= settled).slice(-1)
    const after = frames.filter(({ time }) => time > settled && time <= until)
    const stop = next === undefined && end !== undefined ? [end] : []
    const times = [...[...before, ...after].map(({ time }) => time), ...stop]
    const wait = times.slice(1).reduce((longest, time, last) => Math.max(longest, time - times[last]), 0)
    return { index, wait, followed: after.length > 0 }
  })
  const faults = waits
    .filter(({ wait, followed }) => !followed || wait > limit)
    .map(({ index, wait, followed }) =>
      followed
        ? `after input ${index} no frame came for ${milliseconds(wait)} ms`
        : `no frame came after input ${index}`,
    )
  if (faults.length > 0) return { passed: false, detail: faults.join("; ") }
  const longest = waits.reduce((most, one) => (one.wait > most.wait ? one : most))
  const note = `the longest wait after an input is ${milliseconds(longest.wait)} ms, after input ${longest.index}`
  return { passed: true, detail: "", note }
}

/**
 * Whether every input moved its scroller and left it on a position that was measured. `scale` is the device scale
 * of the take: the page rounds an offset it reports to a device pixel, so an offset within half of one is on the
 * position.
 */
export function landingVerdict(inputs, scrollers, scale) {
  const reach = LANDING_REACH / scale
  const faults = inputs
    .map(({ index, scroller, before, after }) => {
      const positions = scrollers.find(({ name }) => name === scroller)?.positions
      if (positions === undefined) return `input ${index} names ${scroller}, which was not inspected`
      if (!positions.some((position) => Math.abs(after - position) <= reach)) {
        const named = [...positions.slice(0, POSITIONS_NAMED), ...(positions.length > POSITIONS_NAMED ? ["…"] : [])]
        return `input ${index} left ${scroller} at ${after}, on none of ${named.join(", ")}`
      }
      return after === before ? `input ${index} moved nothing` : undefined
    })
    .filter((fault) => fault !== undefined)
  if (faults.length > 0) return { passed: false, detail: faults.join("; ") }
  return { passed: true, detail: "", note: `${count(inputs.length, "input")}, each on a measured position` }
}

/**
 * Whether the inputs are those of the plan, a list of `{ scroller, kind, count }`: counted by scroller and kind
 * they equal it, with nothing more and nothing less, every kind is one of `INPUT_KINDS`, and no input started
 * before the one before it had settled.
 */
export function gesturesVerdict(inputs, plan) {
  const nameOf = ({ scroller, kind }) => `${scroller} by ${kind}`
  const made = tally(inputs.map(nameOf))
  const planned = new Map()
  for (const entry of plan) planned.set(nameOf(entry), (planned.get(nameOf(entry)) ?? 0) + entry.count)
  const unknown = new Set([...inputs, ...plan].map(({ kind }) => kind).filter((kind) => !INPUT_KINDS.includes(kind)))
  const short = [...planned].filter(([name, number]) => (made.get(name) ?? 0) !== number)
  const extra = [...made].filter(([name]) => !planned.has(name))
  const pairs = inputs.slice(1).map((input, at) => [input, inputs[at]])
  const early = pairs.filter(([one, last]) => one.started < last.settled)
  const differences = [
    ...short.map(([name, number]) => `${name}: ${made.get(name) ?? 0} of ${number}`),
    ...extra.map(([name, number]) => `${name}: ${number} not in the plan`),
    ...[...unknown].map((kind) => `the kind "${kind}" is none of ${INPUT_KINDS.join(", ")}`),
    ...early.map(([one, last]) => `input ${one.index} started before input ${last.index} had settled`),
  ]
  return { passed: differences.length === 0, detail: differences.join("; ") }
}

/**
 * Whether two inspections show one page: the address, the text, the images by `src` and `loading`, and the
 * scrollers by name, axis, snap type, behavior and positions are the same. An image may have loaded between the
 * two, so `complete` and `naturalWidth` are not compared.
 */
export function unchangedVerdict(before, after) {
  const told = (what, one, other) => (one === other ? [] : [`${what}: ${one}, then ${other}`])
  const names = ({ scrollers }) => scrollers.map(({ name }) => name).join(", ") || "none"
  const paired = (list, others, same) => (same ? list.map((one, at) => [one, others[at], at + 1]) : [])
  const differences = [
    ...(before.url === after.url ? [] : ["the address"]),
    ...(before.text === after.text ? [] : ["the text"]),
    ...told("the number of images", before.images.length, after.images.length),
    ...paired(before.images, after.images, before.images.length === after.images.length).flatMap(([one, other, at]) =>
      one.src === other.src
        ? told(`the loading of ${fileOf(one.src)}`, one.loading, other.loading)
        : told(`the source of image ${at}`, one.src, other.src),
    ),
    ...told("the scrollers", names(before), names(after)),
    ...paired(before.scrollers, after.scrollers, names(before) === names(after)).flatMap(([one, other]) => [
      ...Object.entries(SCROLLER_FIELDS).flatMap(([field, words]) =>
        told(`the ${words} of ${one.name}`, one[field], other[field]),
      ),
      ...(one.positions.join() === other.positions.join() ? [] : [`the positions of ${one.name}`]),
    ]),
  ]
  return { passed: differences.length === 0, detail: [...new Set(differences)].join("; ") }
}

/** Whether the images are loaded before the take: there is none, or each is complete and has a width of its own. */
export function warmVerdict(images) {
  const cold = images.filter(({ complete, naturalWidth }) => !(complete && naturalWidth > 0))
  const note = images.length === 0 ? "no image to load" : `${count(images.length, "image")} loaded`
  if (cold.length === 0) return { passed: true, detail: "", note }
  const named = cold.slice(0, IMAGES_NAMED).map(({ src }) => fileOf(src))
  const more = cold.length > IMAGES_NAMED ? ` and ${cold.length - IMAGES_NAMED} more` : ""
  return { passed: false, detail: `not loaded: ${named.join(", ")}${more}` }
}

/**
 * Whether every request went where the take may go: its origin is one of `allowed.origins` and its method one of
 * `allowed.methods`. An address that does not parse fails it. A `data:` or a `blob:` address is no request to
 * anywhere: it passes and is not counted.
 */
export function requestsVerdict(requests, allowed) {
  const made = requests
    .filter(({ url }) => !SELF_CONTAINED.test(url))
    .map(({ url, method }) => ({ method, origin: URL.canParse(url) ? new URL(url).origin : undefined }))
  const others = made
    .filter(({ method, origin }) => !allowed.origins.includes(origin) || !allowed.methods.includes(method))
    .map(({ method, origin }) => `${method} to ${origin ?? "an address that does not parse"}`)
  if (others.length > 0) return { passed: false, detail: [...new Set(others)].join("; ") }
  if (made.length === 0) return { passed: true, detail: "", note: "no request" }
  const each = (field) => [...new Set(made.map((request) => request[field]))].join(", ")
  const note = `${count(made.length, "request")}, all ${each("method")} to ${each("origin")}`
  return { passed: true, detail: "", note }
}

/**
 * The hashes in the output of ffmpeg's `framehash` muxer, one for each frame. An empty line and a line that begins
 * with `#` are skipped; any other line holds `stream, dts, pts, duration, size, hash`, and its last field is taken.
 */
export function parseFramehash(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim())
  return lines.filter((line) => line !== "" && !line.startsWith("#")).map((line) => line.split(",").at(-1).trim())
}

/**
 * Whether a joined file decodes to the frames of its parts: `whole`, its hashes, equals the hashes of `parts`, a
 * list of `{ name, hashes }` in the order they were joined, one after another. A file with no frame fails.
 */
export function identityVerdict(parts, whole) {
  const joined = parts.flatMap(({ name, hashes }) =>
    hashes.map((hash, at) => ({ hash, frame: `frame ${at} of ${name}` })),
  )
  if (joined.length !== whole.length)
    return { passed: false, detail: `the file has ${count(whole.length, "frame")}, its parts ${joined.length}` }
  if (whole.length === 0) return { passed: false, detail: "the file has no frame" }
  const at = joined.findIndex(({ hash }, frame) => hash !== whole[frame])
  if (at !== -1) return { passed: false, detail: `frame ${at} of the file is not ${joined[at].frame}` }
  return { passed: true, detail: "", note: `${count(whole.length, "decoded frame")}, each equal to its part's` }
}

/**
 * Whether a file is what was wanted, `{ width, height, rate, frames, audio, marks }`. `probe` is the parsed output
 * of `ffprobe -show_streams -show_format -of json`. The file must hold one video stream of that size, of that many
 * frames a second within one part in a thousand, and of that many frames, and audio only when `audio` is true.
 * `marks`, when it is given, names fields of the video stream with the value each must have, such as
 * `{ color_primaries: "bt709" }`: a file is marked with its color or it is not, whatever its frames hold.
 */
export function conformanceVerdict(probe, wanted) {
  const streams = probe.streams ?? []
  const videos = streams.filter(({ codec_type }) => codec_type === "video")
  const audios = streams.filter(({ codec_type }) => codec_type === "audio").length
  if (videos.length !== 1) return { passed: false, detail: `the file has ${count(videos.length, "video stream")}` }
  const [video] = videos
  const { codec_name, width, height, r_frame_rate = "", nb_read_frames, nb_frames } = video
  const size = `${wanted.width}x${wanted.height}`
  const [above, below = "1"] = r_frame_rate.split("/")
  const counted = nb_read_frames ?? nb_frames
  const differences = []
  if (`${width}x${height}` !== size) differences.push(`the size is ${width}x${height}, not ${size}`)
  if (!(Math.abs(Number(above) / Number(below) - wanted.rate) <= wanted.rate * RATE_TOLERANCE))
    differences.push(`the rate is ${r_frame_rate || "unknown"}, not ${wanted.rate} frames a second`)
  if (Number(counted) !== wanted.frames)
    differences.push(`the file has ${counted ?? "an unknown number of"} frames, not ${wanted.frames}`)
  if (wanted.audio && audios === 0) differences.push("the file has no audio")
  if (!wanted.audio && audios > 0) differences.push(`the file has ${count(audios, "audio stream")}`)
  for (const [field, mark] of Object.entries(wanted.marks ?? {}))
    if (video[field] !== mark) differences.push(`${field} is ${video[field] ?? "not there"}, not ${mark}`)
  if (differences.length > 0) return { passed: false, detail: differences.join("; ") }
  const audio = wanted.audio ? "audio" : "no audio"
  const note = `${codec_name} ${size}, ${wanted.rate} frames a second, ${count(wanted.frames, "frame")}, ${audio}`
  return { passed: true, detail: "", note }
}
