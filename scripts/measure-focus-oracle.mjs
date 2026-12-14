import { firstLine } from "./measure-shared.mjs"
import { blurLastIn, readStopIn, resolveIn, scrollIn, settleIn } from "./measure-focus-page.mjs"
import { isNoise, verdictOf } from "./measure-focus-judge.mjs"

/** The viewports of every page: a copy of the check's own defaults, which a plain script cannot import. */
export const VIEWPORTS = ["1440x900", "375x812-touch"]
/** The colour scheme of every load. */
export const SCHEME = "light"
/** How many times Tab is pressed at most in one walk. */
export const MAX_STOPS = 200
/** How long a page may take to load, and one step of a walk, in milliseconds. */
const LOAD_MS = 30_000
/** How long the whole of one load, with its walk, may take, in milliseconds. */
const WALK_MS = 180_000
/** What a load that took too long says. */
const TOO_LONG = "took over 180 seconds"
/** How a request that is stopped is told to the page. */
const BLOCKED = "blockedbyclient"
/** The form of a viewport's name. */
const VIEWPORT_FORM = /^(\d+)x(\d+)(-touch)?$/
/**
 * How long to wait between two shots of a state that has not come to rest, in milliseconds. Measured: a page whose
 * media controls or video are still settling reads differently from one run to the next, while a page at rest gives
 * the same bytes shot after shot; so a state is imaged only once two shots in a row agree.
 */
export const REST_WAIT_MS = 100
/** How many shots a state may take at most to come to rest; a state that never does in that many is moving. */
export const REST_SHOTS = 10
/** What an unstable stop says of why: the images differ in size, the page scrolled during the blur, or a state kept moving. */
export const UNSTABLE = { size: "size", scroll: "scroll", moving: "moving" }

/** The width, the height and the touch of a viewport's name such as `375x812-touch`. */
export function viewportOf(label) {
  const [, width, height, touch] = VIEWPORT_FORM.exec(label) ?? []
  if (width === undefined) throw new Error(`not a viewport: ${label}`)
  return { width: Number(width), height: Number(height), touch: touch !== undefined }
}

/** The image of the viewport, not of the page. */
const shot = (page) => page.screenshot({ animations: "disabled", caret: "hide", scale: "css" })

/**
 * Takes the image of a state that has come to rest: a shot and another straight away; when they differ in noise only
 * the second is the image; else waits `wait(REST_WAIT_MS)` and shoots again, and so on until two shots in a row agree
 * or `REST_SHOTS` are taken. `take()` gives a shot; `differing(one, other)` how many pixels differ, or null when
 * they cannot be compared. Gives `{ image, shots, moving }`, `moving` when no two in a row agreed.
 */
export async function atRest({ take, differing, wait }) {
  let previous = await take()
  for (let shots = 2; ; shots += 1) {
    const image = await take()
    const count = await differing(previous, image)
    if (count !== null && isNoise(count)) return { image, shots, moving: false }
    if (shots >= REST_SHOTS) return { image, shots, moving: true }
    previous = image
    await wait(REST_WAIT_MS)
  }
}

/** The image of the page's state once it has come to rest; see `atRest`. */
const imageAtRest = (page, differ) =>
  atRest({
    take: () => shot(page),
    differing: async (one, other) => (await differ.compare(one, other, null))?.after ?? null,
    wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  })

/** Whether two scroll positions are the same. */
const sameScroll = (one, other) => one[0] === other[0] && one[1] === other[1]

/**
 * Opens one page in a fresh context as the check does: the viewport, the light scheme, reduced motion; every
 * request to another origin than `origin` stopped; loaded, its fonts ready and two frames settled.
 */
export async function openLoad(browser, origin, url, label) {
  const { width, height, touch } = viewportOf(label)
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: SCHEME,
    reducedMotion: "reduce",
    ...(touch && { isMobile: true, hasTouch: true }),
  })
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(BLOCKED),
    )
    const page = await context.newPage()
    page.setDefaultTimeout(LOAD_MS)
    await page.goto(url, { waitUntil: "load", timeout: LOAD_MS })
    await page.evaluate(settleIn, true)
    return { context, page, viewport: { width, height } }
  } catch (error) {
    await context.close().catch(() => {})
    throw error
  }
}

/**
 * Walks the loaded page with Tab, at most `MAX_STOPS` presses, and asks of every stop whether the pixels of the
 * viewport differ while it holds focus. It takes no finding: the verdicts are decided here, alone. Gives the `stops`,
 * how the walk `ended` (`left`, `returned` or `limit`), whether the settled page came to rest (`still`), the kept
 * `elements` and, with `keepImages`, the `images` of each stop (null for a frame or a media element's controls). Each
 * stop has `shots`: how many shots its focused and its blurred state took to come to rest.
 */
export async function walk(load, differ, { keepImages = false } = {}) {
  const { page } = load
  const elements = await page.evaluateHandle(() => [])
  const resting = () => imageAtRest(page, differ)
  const settled = await resting()
  let previous = { image: settled.image, scroll: await page.evaluate(scrollIn) }
  const stops = []
  const images = []
  let ended = "limit"
  for (let presses = 0; presses < MAX_STOPS; presses += 1) {
    await page.keyboard.press("Tab")
    await page.evaluate(settleIn, false)
    const read = await page.evaluate(readStopIn, elements)
    if (read.end) {
      ended = read.end
      break
    }
    if (read.repeat) continue
    const { scroll, ...stop } = read.stop
    if (stop.kind === "frame" || stop.kind === "media") {
      stops.push({ ...stop, pixels: null, box: null, shots: null, unstable: null, oracle: null })
      images.push(null)
      previous = null
      continue
    }
    const focused = await resting()
    await page.evaluate(blurLastIn, elements)
    await page.evaluate(settleIn, false)
    const scrolled = await page.evaluate(scrollIn)
    const after = await resting()
    const before = previous !== null && sameScroll(previous.scroll, scroll) ? previous.image : null
    const counts = await differ.compare(focused.image, after.image, before)
    const { box = null, ...pixels } = counts ?? { after: null, before: null, both: null }
    let unstable = null
    if (counts === null) unstable = UNSTABLE.size
    else if (!sameScroll(scroll, scrolled)) unstable = UNSTABLE.scroll
    else if (focused.moving || after.moving) unstable = UNSTABLE.moving
    const shots = [focused.shots, after.shots]
    stops.push({ ...stop, pixels, box, shots, unstable, oracle: verdictOf(pixels, unstable !== null) })
    images.push(keepImages ? { focused: focused.image, after: after.image, before } : null)
    previous = { image: after.image, scroll: scrolled }
  }
  return { stops, ended, still: !settled.moving, elements, images }
}

/** For each selector what it names among the walk's elements: `{ named, stops }`; see `resolveIn`. */
export function resolveSelectors(load, walked, selectors) {
  return load.page.evaluate(resolveIn, [walked.elements, selectors])
}

/**
 * Loads a page, walks it and then resolves the `selectors` (the findings' of the same load) among the walk's stops,
 * in the page, before the context closes. Gives `{ ran: true, stops, ended, still, images, matches }`, or
 * `{ ran: false, why }` when the page did not load, the walk threw, went to another address or took too long.
 */
export async function walkLoad(browser, differ, { origin, url, viewport, keepImages }, selectors) {
  let load
  let timer
  const late = new Promise((done) => {
    timer = setTimeout(() => done({ ran: false, why: TOO_LONG }), WALK_MS)
  })
  const run = async () => {
    load = await openLoad(browser, origin, url, viewport)
    const walked = await walk(load, differ, { keepImages })
    if (load.page.url().split("#")[0] !== new URL(url).href.split("#")[0])
      throw new Error("the page went to another address")
    const matches = await resolveSelectors(load, walked, selectors)
    const { stops, ended, still, images } = walked
    return { ran: true, stops, ended, still, images, matches }
  }
  try {
    return await Promise.race([run().catch((error) => ({ ran: false, why: firstLine(error.message) })), late])
  } finally {
    clearTimeout(timer)
    await load?.context.close().catch(() => {})
  }
}
