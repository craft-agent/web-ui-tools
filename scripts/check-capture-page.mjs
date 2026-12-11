/**
 * What `check-capture.mjs` does to the page: how it is opened, read, moved and recorded. The page is moved by input
 * alone. What is evaluated in it only reads: nothing here sets a scroll position, a style or an attribute.
 */
import { createHash } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"
import { LANDING_REACH } from "./check-capture-ledger.mjs"

/** The page a target is created on, before its size is set and the address is loaded. */
const BLANK = "about:blank"
/** The domains of the protocol a page handle listens to. */
const DOMAINS = ["Page", "Network"]
/** The events that end a request of the page. */
const LOAD_ENDS = ["Network.loadingFinished", "Network.loadingFailed"]
/** How long a page may take to load and come to rest. */
const LOAD_LIMIT_MS = 30_000
/** How long a loaded page must have asked for nothing, with nothing still loading, to be at rest. */
const QUIET_MS = 500
/** The wait between two looks at whether a page is at rest. */
const QUIET_POLL_MS = 50
/**
 * The fields an element is read through on each axis: whether it scrolls, how far, where it is, and its rectangle
 * with the border that lies before its own box. `align` is where the axis stands in `scroll-snap-align`.
 */
const AXES = {
  y: {
    overflow: "overflowY",
    scroll: "scrollHeight",
    client: "clientHeight",
    offset: "scrollTop",
    start: "top",
    size: "height",
    border: "clientTop",
    viewport: "innerHeight",
    align: 0,
  },
  x: {
    overflow: "overflowX",
    scroll: "scrollWidth",
    client: "clientWidth",
    offset: "scrollLeft",
    start: "left",
    size: "width",
    border: "clientLeft",
    viewport: "innerWidth",
    align: 1,
  },
}
/** The values of `overflow` under which an element scrolls. */
const SCROLLING = ["auto", "scroll"]
/** What a gesture must not start on: a link or a control would take it for a press. */
const CONTROLS = 'a, button, input, select, textarea, summary, [role="button"]'
/** The most characters of an element's words a message names it with. */
const NAME_LIMIT = 40
/** Where a gesture starts and ends along its axis, as shares of the scroller's visible rectangle. */
const REACH = { from: 0.75, to: 0.25 }
/** The directions of an input, each with the sign of a wheel that turns that way. */
const DIRECTIONS = { forward: 1, backward: -1 }
/** The id of the one touch point of a swipe. */
const TOUCH_ID = 1
/** How many moves a swipe has between its start and its end. */
const SWIPE_STEPS = 10
/** How long the moves of a swipe take, in milliseconds. */
const SWIPE_MS = 160
/** How far a wheel input turns, in CSS pixels. */
const WHEEL_DELTA = 400
/** The wait between two reads of an offset after an input. */
const SETTLE_POLL_MS = 30
/** How long an offset must stay the same for its scroller to have settled. */
const STILL_MS = 400
/** How long a scroller may keep moving after an input before the input fails. */
const SETTLE_LIMIT_MS = 10_000
/** The most inputs one traversal makes. */
const TRAVERSE_LIMIT = 40
/** How long a recording goes on after its take has ended. */
const TAIL_MS = 300
/** What a recording asks of the screencast: every frame the browser draws, without loss. */
const SCREENCAST = { format: "png", everyNthFrame: 1 }

/** In the page: what an inspection reads. Positions are measured from the rectangles as they are, and not rounded. */
function readPage(axes, scrolling) {
  const scrollers = []
  for (const element of document.querySelectorAll("*")) {
    const style = getComputedStyle(element)
    for (const [axis, at] of Object.entries(axes)) {
      const most = element[at.scroll] - element[at.client]
      if (!(most > 0) || !scrolling.includes(style[at.overflow])) continue
      const edge = element.getBoundingClientRect()[at.start] + element[at.border]
      const distances = [...element.children].flatMap((child) => {
        const aligns = getComputedStyle(child).scrollSnapAlign.split(" ")
        const align = aligns[at.align] ?? aligns[0]
        const rect = child.getBoundingClientRect()
        if (align === "start") return [rect[at.start] - edge]
        if (align === "center") return [rect[at.start] + rect[at.size] / 2 - (edge + element[at.client] / 2)]
        return []
      })
      const positions = distances.map((distance) => Math.min(most, Math.max(0, element[at.offset] + distance)))
      scrollers.push({
        name: element.id,
        axis,
        snapType: style.scrollSnapType,
        behavior: style.scrollBehavior,
        positions: [...new Set(positions)].sort((one, other) => one - other),
      })
    }
  }
  const images = [...document.images].map(({ src, loading, complete, naturalWidth }) => ({
    src,
    loading,
    complete,
    naturalWidth,
  }))
  return { url: location.href, text: document.body.innerText, images, scrollers }
}

/** In the page: the offset of the element with an id, read through the field of its axis. */
function readOffset(id, field) {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`no element of the page has the id ${id}`)
  return element[field]
}

/**
 * In the page: the two ends of a gesture in the part of a scroller's box that is in the viewport, and the link or
 * the control the first of them is on, when it is on one.
 */
function readGesture(id, axis, axes, reach, controls, limit) {
  const element = document.getElementById(id)
  if (element === null) throw new Error(`no element of the page has the id ${id}`)
  const box = element.getBoundingClientRect()
  const visible = ({ start, border, client, viewport }) => {
    const from = Math.max(0, box[start] + element[border])
    return { from, length: Math.min(window[viewport], box[start] + element[border] + element[client]) - from }
  }
  const along = visible(axes[axis])
  const across = visible(axes[axis === "y" ? "x" : "y"])
  const point = (share) => {
    const [far, middle] = [along.from + along.length * share, across.from + across.length / 2]
    return axis === "x" ? { x: far, y: middle } : { x: middle, y: far }
  }
  const [from, to] = [point(reach.from), point(reach.to)]
  const control = document.elementFromPoint(from.x, from.y)?.closest(controls)
  const words = control?.textContent.trim().replace(/\s+/g, " ").slice(0, limit)
  return { from, to, control: control ? `<${control.localName}> "${words}"` : null }
}

/** Evaluates a function in the page, which only reads, with arguments that are plain data, and gives its value. */
async function read({ client, session }, reader, ...args) {
  const expression = `(${reader})(${args.map((arg) => JSON.stringify(arg)).join(", ")})`
  const answer = await client.send("Runtime.evaluate", { expression, returnByValue: true }, session)
  const thrown = answer.exceptionDetails
  if (thrown !== undefined) throw new Error(thrown.exception?.description ?? thrown.text)
  return answer.result.value
}

/** Whether an offset is on a position at a device scale: within half a device pixel of it. */
export function isOn(offset, position, scale) {
  return Math.abs(offset - position) <= LANDING_REACH / scale
}

/**
 * Opens a page of `width` by `height` CSS pixels on an address, and waits for it to load and come to rest: the
 * images it loads lazily near the viewport are asked for only after its load event. It gives the handle the other
 * functions take, `{ client, session, requests }`: `requests` lists `{ url, method }` for every request the page
 * makes, those it makes later too.
 */
export async function openPage(client, { url, width, height }) {
  const { targetId } = await client.send("Target.createTarget", { url: BLANK })
  const { sessionId: session } = await client.send("Target.attachToTarget", { targetId, flatten: true })
  const page = { client, session, requests: [] }
  const loading = new Set()
  let loaded = false
  let stirred = Date.now()
  const hear = (method, handler) =>
    client.on(method, (params, from) => {
      if (from !== session) return
      stirred = Date.now()
      handler(params)
    })
  hear("Network.requestWillBeSent", ({ requestId, request }) => {
    loading.add(requestId)
    page.requests.push({ url: request.url, method: request.method })
  })
  for (const method of LOAD_ENDS) hear(method, ({ requestId }) => loading.delete(requestId))
  for (const domain of DOMAINS) await client.send(`${domain}.enable`, {}, session)
  // The size only: the scale is the one the browser was started with, which is the scale of the frames it sends.
  const metrics = { width, height, deviceScaleFactor: 0, mobile: true }
  await client.send("Emulation.setDeviceMetricsOverride", metrics, session)
  hear("Page.loadEventFired", () => {
    loaded = true
  })
  const { errorText } = await client.send("Page.navigate", { url }, session)
  if (errorText !== undefined) throw new Error(`the page did not load: ${errorText}`)
  const deadline = Date.now() + LOAD_LIMIT_MS
  while (!loaded || loading.size > 0 || Date.now() - stirred < QUIET_MS) {
    if (Date.now() > deadline) throw new Error(`the page did not load and come to rest in ${LOAD_LIMIT_MS / 1000} s`)
    await delay(QUIET_POLL_MS)
  }
  return page
}

/**
 * Inspects the page, as the ledger holds an inspection: its address, a hash of its text, its images, and every
 * element that scrolls on an axis, named by its id, with the positions it can settle on.
 */
export async function inspect(page) {
  const found = await read(page, readPage, AXES, SCROLLING)
  return { ...found, text: createHash("sha256").update(found.text).digest("hex") }
}

/** The offset of a scroller of an inspection now, in CSS pixels. */
export function offsetOf(page, scroller) {
  return read(page, readOffset, scroller.name, AXES[scroller.axis].offset)
}

/**
 * The two ends of a gesture on a scroller, `{ from, to }`, each `{ x, y }`: along its axis from 75% to 25% of its
 * visible rectangle for `"forward"`, the reverse for `"backward"`, and across it at the middle. A gesture that
 * would start on a link or a control throws.
 */
async function startPoint(page, scroller, direction) {
  const reach = direction === "forward" ? REACH : { from: REACH.to, to: REACH.from }
  const { name, axis } = scroller
  const { from, to, control } = await read(page, readGesture, name, axis, AXES, reach, CONTROLS, NAME_LIMIT)
  if (control !== null) throw new Error(`a gesture ${direction} on ${name} would start on ${control}`)
  return { from, to }
}

/**
 * Reads a scroller's offset until it has stayed the same for a while. It gives `settled`, when the last change was
 * seen; `moving`, when the read before that one was asked, after which the offset still changed, so that the page
 * moved after it; and `after`, the offset then. Both times are `ended` when no change was seen, and `moving` is
 * `ended` too when the first read saw the last change.
 */
async function settle(page, scroller, before, ended) {
  const begun = Date.now()
  let [after, settled, moving, seen] = [before, ended, ended, begun]
  let asked = ended
  for (;;) {
    const asking = Date.now() / 1000
    const offset = await offsetOf(page, scroller)
    const now = Date.now()
    if (offset !== after) [after, settled, moving, seen] = [offset, now / 1000, asked, now]
    else if (now - seen >= STILL_MS) return { settled, moving, after }
    if (now - begun > SETTLE_LIMIT_MS)
      throw new Error(`${scroller.name} was still moving ${SETTLE_LIMIT_MS / 1000} s after an input`)
    asked = asking
    await delay(SETTLE_POLL_MS)
  }
}

/**
 * Swipes a scroller by touch, once, and waits for it to settle: a touch down, moves on a timer and a touch up, sent
 * without waiting for the answer to each, since waiting stretches the swipe. It gives the input as the ledger
 * holds it, without its `index`; its times are in seconds since the epoch, on this process's clock.
 */
export async function swipe(page, scroller, direction) {
  const { from, to } = await startPoint(page, scroller, direction)
  const before = await offsetOf(page, scroller)
  const answers = []
  const touch = (type, touchPoints) => {
    const answer = page.client.send("Input.dispatchTouchEvent", { type, touchPoints }, page.session)
    answers.push(
      answer.then(
        () => undefined,
        (error) => error,
      ),
    )
  }
  const until = (due) => delay(Math.max(0, due - Date.now()))
  const started = Date.now()
  touch("touchStart", [{ ...from, id: TOUCH_ID }])
  for (let step = 1; step <= SWIPE_STEPS; step += 1) {
    await until(started + (SWIPE_MS * step) / SWIPE_STEPS)
    const share = step / SWIPE_STEPS
    touch("touchMove", [{ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, id: TOUCH_ID }])
  }
  await until(started + SWIPE_MS + SWIPE_MS / SWIPE_STEPS)
  const ended = Date.now() / 1000
  touch("touchEnd", [])
  const failure = (await Promise.all(answers)).find((answer) => answer !== undefined)
  if (failure !== undefined) throw failure
  const input = { kind: "touch", scroller: scroller.name, started: started / 1000, ended }
  return { ...input, ...(await settle(page, scroller, before, ended)), before }
}

/** Turns the wheel over a scroller, once, and waits for it to settle. It gives the input as `swipe` does. */
export async function wheel(page, scroller, direction) {
  const { from } = await startPoint(page, scroller, direction)
  const before = await offsetOf(page, scroller)
  const delta = DIRECTIONS[direction] * WHEEL_DELTA
  const deltas = { deltaX: scroller.axis === "x" ? delta : 0, deltaY: scroller.axis === "y" ? delta : 0 }
  const started = Date.now() / 1000
  await page.client.send("Input.dispatchMouseEvent", { type: "mouseWheel", ...from, ...deltas }, page.session)
  const input = { kind: "wheel", scroller: scroller.name, started, ended: started }
  return { ...input, ...(await settle(page, scroller, before, started)), before }
}

/**
 * Goes through a scroller by touch, so that what it loads lazily is loaded: toward its end until it is on its last
 * position or an input moves nothing, then back the same way to its first. It gives how many inputs it made, and
 * throws when those reach the limit.
 */
export async function traverse(page, scroller) {
  return swipeThrough(page, scroller, { forward: scroller.positions.at(-1), backward: scroller.positions[0] })
}

/**
 * Takes a scroller back to its first position by touch, which is where a take starts. It gives how many inputs it
 * made, and throws when those reach the limit.
 */
export async function rewind(page, scroller) {
  return swipeThrough(page, scroller, { backward: scroller.positions[0] })
}

/**
 * Swipes a scroller each way of `ends` in turn, until it is on the position given for that way or an input moves
 * nothing. It gives how many inputs it made, and throws when those reach the limit.
 */
async function swipeThrough(page, scroller, ends) {
  const scale = await read(page, () => devicePixelRatio)
  let inputs = 0
  for (const [direction, end] of Object.entries(ends)) {
    while (!isOn(await offsetOf(page, scroller), end, scale)) {
      if (inputs === TRAVERSE_LIMIT) throw new Error(`${scroller.name} was not gone through in ${inputs} inputs`)
      const { before, after } = await swipe(page, scroller, direction)
      inputs += 1
      if (after === before) break
    }
  }
  return inputs
}

/**
 * Records the page while `take` runs, and a moment longer. It gives `{ frames, stopped }`: the frames in the order
 * they came, each `{ index, time, bytes }`, where `time` is the browser's timestamp, in seconds since the epoch,
 * and `bytes` the image; and the moment the recording was told to stop, on this process's clock. A frame is
 * acknowledged as it comes, before anything else, and nothing is decoded while the recording runs.
 */
export async function record(page, take) {
  const { client, session } = page
  const received = []
  const off = client.on("Page.screencastFrame", ({ sessionId, data, metadata }, from) => {
    if (from !== session) return
    client.send("Page.screencastFrameAck", { sessionId }, session).catch(() => {})
    received.push({ time: metadata.timestamp, data })
  })
  let stopped
  try {
    await client.send("Page.startScreencast", SCREENCAST, session)
    await take()
    await delay(TAIL_MS)
    stopped = Date.now() / 1000
    await client.send("Page.stopScreencast", {}, session)
  } finally {
    off()
  }
  const frames = received.map(({ time, data }, index) => ({ index, time, bytes: Buffer.from(data, "base64") }))
  return { frames, stopped }
}
