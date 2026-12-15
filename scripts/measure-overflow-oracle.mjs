import { openLoad, viewportOf } from "./measure-load.mjs"
import { frameLeftIn, reachIn, resolveIn, startIn, viewportTagIn } from "./measure-overflow-page.mjs"
import { firstLine } from "./measure-shared.mjs"

/** What the oracle calls a page: it fits, scrolls, or is cut off (content out of reach of a person). */
export const CLASS = { fits: "fits", scrolls: "scrolls", cut: "cut" }
/**
 * The kinds of viewport tag: the page has none; its `content` sets the width to the device's and no initial scale;
 * it sets that width and an initial scale of 1; or it is something else. Measured: at a touch viewport a page whose
 * tag sets the width alone is zoomed out until wider content fits, and one whose tag also sets the scale scrolls.
 */
export const TAG = {
  none: "none",
  deviceWidth: "device-width",
  scaled: "device-width, initial-scale=1",
  other: "other",
}
/** The words of a viewport tag's `content` that set the layout width to the device's. */
const DEVICE_WIDTH = /(?:^|[\s,;])width\s*=\s*device-width\b/i
/** The words of a viewport tag's `content` that set an initial scale. */
const INITIAL_SCALE = /(?:^|[\s,;])initial-scale\s*=/i
/** The words that set the initial scale to 1, with or without zeros after the point. */
const INITIAL_SCALE_ONE = /(?:^|[\s,;])initial-scale\s*=\s*1(?:\.0*)?(?![.\d])/i
/** What the message of an error of the network itself holds. */
const NETWORK_ERROR = /net::ERR_/
/** The kinds of input, in the order they are tried. */
export const INPUT = { keys: "keys", wheel: "wheel", swipe: "swipe" }
/** The two directions an input moves the page towards. */
export const DIRECTION = { right: "right", left: "left" }
/** How many pixels the page must move for an input, or the script, to count as having moved it. */
export const MIN_MOVE = 1
/** How many times each arrow key is pressed, one press being one input. */
export const KEY_PRESSES = 5
/** The keys that move the page sideways, by the direction they move it. */
const KEYS = { right: "ArrowRight", left: "ArrowLeft" }
/** The heights of the view a gesture is made at, as fractions of its height: a sixth, a half and five sixths. */
export const HEIGHTS = [1 / 6, 1 / 2, 5 / 6]
/**
 * How far a gesture travels, in pixels of the view. Measured on the written cases: a swipe of this distance, made
 * from the middle of a view 375 wide, stays inside it. On a page that overflows by more, a swipe moved the page by
 * 128 to 167 pixels, a different amount from run to run, and a wheel in a window by 150; on a page that overflows by
 * less, by what it overflows by, 8 pixels at the least among the cases.
 */
export const GESTURE_DISTANCE = 150
/**
 * How fast a gesture travels, in pixels a second. Measured on the 80 loads of the written cases, twice at each of
 * 1200, 4000 and 10000: every class was the same in all six runs. A load whose page does not move took about 2.3
 * seconds at 1200, 1.8 at 4000 and 1.6 at 10000; at 4000 the swipe still takes the browser about 200 ms, so a faster
 * gesture gains little.
 */
export const GESTURE_SPEED = 4000
/**
 * How many frames in a row the left of the visual viewport must be the same for the page to be at rest. Measured:
 * the position last changed by the fifth frame read, counted from before the gesture was sent, in 20 loads of pages
 * that scroll, with a wheel in a window and a swipe at a touch viewport; and a page with smooth scrolling read as
 * scrolling to the arrow key.
 */
export const REST_FRAMES = 4
/**
 * How many frames are read at most, waiting for the page to come to rest, about two seconds; after them the last
 * position is taken.
 */
export const REST_MAX_FRAMES = 120
/** How many milliseconds make a second. */
const MS_PER_SECOND = 1000
/** How long the whole of one load, with its inputs, may take, in milliseconds. */
const MEASURE_MS = 120_000
/** What a load that took too long says. */
const TOO_LONG = `took over ${MEASURE_MS / MS_PER_SECOND} seconds`
/** The digits a position and a move are kept to, so that a sum of floating point numbers reads the same each time. */
const DIGITS = 100
/** The scale under which the browser shows a page zoomed out. */
const FULL_SCALE = 1

/** A number kept to the digits of `DIGITS`. */
const kept = (value) => Math.round(value * DIGITS) / DIGITS

/** An address without its fragment, which a page may change without going to another page. */
const withoutFragment = (address) => address.split("#")[0]

/**
 * The inputs tried on a view of `width` by `height`, in the order they are tried. In a window: each arrow key
 * `KEY_PRESSES` times, towards the right and then towards the left, then a wheel gesture at each of the `HEIGHTS`
 * towards the right and then the same towards the left. At a touch viewport: a swipe at each height towards the
 * right and then towards the left, and no keys. Each is `{ input, at, direction, x, y }`, `at` the index of the height
 * (null for a key) and `x`, `y` where a gesture is made (null for a key).
 */
export function inputsOf({ width, height, touch }) {
  const keys = [DIRECTION.right, DIRECTION.left].flatMap((direction) =>
    Array.from({ length: KEY_PRESSES }, () => ({ input: INPUT.keys, at: null, direction, x: null, y: null })),
  )
  const gestures = [DIRECTION.right, DIRECTION.left].flatMap((direction) =>
    HEIGHTS.map((fraction, at) => ({
      input: touch ? INPUT.swipe : INPUT.wheel,
      at,
      direction,
      x: Math.round(width / 2),
      y: Math.round(height * fraction),
    })),
  )
  return touch ? gestures : [...keys, ...gestures]
}

/**
 * Reads the position with `read()` once per frame until it has been the same for `same` frames in a row, or `max`
 * frames are read. Gives the last one read. `read()` waits for a frame itself.
 */
export async function restedAt({ read, same = REST_FRAMES, max = REST_MAX_FRAMES }) {
  let last = await read()
  let equal = 1
  for (let frames = 1; frames < max && equal < same; frames += 1) {
    const next = await read()
    equal = next === last ? equal + 1 : 1
    last = next
  }
  return last
}

/**
 * Tries the `inputs` in order and stops at the first that moves the page. `send(input)` makes an input; `position()`
 * gives where the page is once it is at rest. An input moved the page when the position after it differs from the
 * one before it (`start` for the first) by `MIN_MOVE` or more. Gives `{ tried, moved }`: each input tried as
 * `{ input, at, direction, moved }` with the signed pixels it moved the page, and whether the last of them moved it.
 */
export async function tryInputs({ inputs, send, position, start }) {
  const tried = []
  let before = start
  for (const one of inputs) {
    await send(one)
    const after = await position()
    const by = kept(after - before)
    tried.push({ input: one.input, at: one.at, direction: one.direction, moved: by })
    if (Math.abs(by) >= MIN_MOVE) return { tried, moved: true }
    before = after
  }
  return { tried, moved: false }
}

/**
 * The class of a page: `scrolls` when an input moved it; else `cut` when the script moved it, either way, by
 * `MIN_MOVE` or more (`reach` is `[left, right]`, null when it was not asked); else `fits`.
 */
export function classOf(moved, reach) {
  if (moved) return CLASS.scrolls
  if (reach !== null && reach.some((by) => Math.abs(by) >= MIN_MOVE)) return CLASS.cut
  return CLASS.fits
}

/** Whether a page is shown zoomed out: at a touch viewport, its start's scale is under 1. Never in a window. */
export function isShrunk(touch, scale) {
  return touch && scale < FULL_SCALE
}

/** The function that makes one input in the loaded page of a session of the browser's protocol. */
function senderOf(load, session, touch) {
  const source = touch ? "touch" : "mouse"
  return (one) => {
    if (one.input === INPUT.keys) return load.page.keyboard.press(KEYS[one.direction])
    const towards = one.direction === DIRECTION.right ? -GESTURE_DISTANCE : GESTURE_DISTANCE
    return session.send("Input.synthesizeScrollGesture", {
      x: one.x,
      y: one.y,
      xDistance: towards,
      yDistance: 0,
      gestureSourceType: source,
      speed: GESTURE_SPEED,
      preventFling: true,
    })
  }
}

/**
 * The kind of a viewport tag, from its `content` (null when the page has none): `none`; `device-width` when it sets
 * the width to the device's and no initial scale; `device-width, initial-scale=1` when it sets both; else `other`,
 * which a tag with another width or another initial scale is.
 */
export function tagOf(content) {
  if (content === null) return TAG.none
  if (!DEVICE_WIDTH.test(content)) return TAG.other
  if (INITIAL_SCALE_ONE.test(content)) return TAG.scaled
  return INITIAL_SCALE.test(content) ? TAG.other : TAG.deviceWidth
}

/**
 * Opens a page with `open()`, and once more when the first try fails with an error of the network itself (`net::ERR_…`).
 * Gives `{ value, retried }`. A second failure, or any other error, is thrown; the error is given `retried` too.
 */
export async function openWithRetry(open) {
  try {
    return { value: await open(), retried: false }
  } catch (first) {
    if (!NETWORK_ERROR.test(String(first?.message))) throw first
    try {
      return { value: await open(), retried: true }
    } catch (second) {
      throw Object.assign(second, { retried: true })
    }
  }
}

/**
 * Loads a page, moves it as the inputs of `inputsOf` do and tells what a person gets. `spec` is `{ origin, url,
 * viewport, causeId, added }`: `causeId` the id of the element that causes the overflow, or null; `added` whether
 * the page holds a cause that was added. The `selectors` are resolved against the cause in the page before the context
 * closes. A load whose navigation fails with an error of the network is tried once more (`retried`). Gives `{ ran:
 * true, start: { left, top, scale }, tag: { content, kind }, tried, reach, class, shrunk, known, placed, retried,
 * matches }`, or `{ ran: false, why, retried }` when the page did not load, went to another address, threw or took too
 * long. What it cannot see: a page whose root snaps its scrolling back reads as cut off at a touch viewport, since a
 * swipe of this length returns to where it started, and content that an ancestor clips is not seen at all, since
 * nothing of the page moves.
 */
export async function measureLoad(browser, { origin, url, viewport, causeId, added }, selectors) {
  let load
  let timer
  let retried = false
  const late = new Promise((done) => {
    timer = setTimeout(() => done({ ran: false, why: TOO_LONG, retried }), MEASURE_MS)
  })
  const run = async () => {
    const opened = await openWithRetry(() => openLoad(browser, origin, url, viewport)).catch((error) => {
      retried = error.retried === true
      throw error
    })
    load = opened.value
    retried = opened.retried
    const { page, context } = load
    const view = viewportOf(viewport)
    const read = await page.evaluate(startIn)
    const content = await page.evaluate(viewportTagIn)
    const [left, top, scale] = read.map(kept)
    const session = await context.newCDPSession(page)
    const { tried, moved } = await tryInputs({
      inputs: inputsOf(view),
      send: senderOf(load, session, view.touch),
      position: () => restedAt({ read: () => page.evaluate(frameLeftIn) }),
      start: left,
    })
    const reach = moved ? null : (await page.evaluate(reachIn, [left, top])).map(kept)
    if (withoutFragment(page.url()) !== withoutFragment(new URL(url).href))
      throw new Error("the page went to another address")
    const found = await page.evaluate(resolveIn, [causeId, selectors])
    return {
      ran: true,
      start: { left, top, scale },
      tag: { content, kind: tagOf(content) },
      tried,
      reach,
      class: classOf(moved, reach),
      shrunk: isShrunk(view.touch, read[2]),
      known: found.known,
      placed: added ? found.placed : null,
      retried,
      matches: found.matches,
    }
  }
  try {
    return await Promise.race([run().catch((error) => ({ ran: false, why: firstLine(error.message), retried })), late])
  } finally {
    clearTimeout(timer)
    await load?.context.close().catch(() => {})
  }
}
