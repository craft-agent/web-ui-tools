import { setTimeout as delay } from "node:timers/promises"
import { SCHEME, WINDOW, settleIn, viewportOf } from "./measure-load.mjs"
import { firstLine } from "./measure-shared.mjs"
import { LOAD_MS, NO_BROWSER, openContext } from "./measure-skill-build-browser.mjs"
import { serving } from "./measure-skill-follow-plants.mjs"

/** The modes a page is probed in, in order. */
export const MODES = ["motion", "reduced", "plain"]

/**
 * How each mode opens its context. With scripts off the page's own scripts never run, and motion is not reduced: it
 * is the page a visitor with no preference gets when its scripts do not load.
 */
const MODE_OPTIONS = {
  motion: { reducedMotion: "no-preference" },
  reduced: { reducedMotion: "reduce" },
  plain: { reducedMotion: "no-preference", javaScriptEnabled: false },
}
/** The window every mode is probed in. */
const VIEWPORT = Object.freeze({ width: viewportOf(WINDOW).width, height: viewportOf(WINDOW).height })
/** How long a page with scripts off is given after its load for what its styles start, in milliseconds. */
const PLAIN_PAUSE_MS = 200
/** How long the page is sampled once the trigger is set off, in milliseconds. */
const SAMPLE_MS = 2000
/** The time between the two snapshots that are held against each other to see that a page is at rest. */
const REST_PAUSE_MS = 100
/** How long a page is given to come to rest before its trigger is set off, in milliseconds. */
const REST_MOST_MS = 3000
/** The time between two snapshots, in milliseconds: one frame at 60 Hz. */
const SNAPSHOT_MS = 16
/** The most elements of a section that are watched. */
const MOST_WATCHED = 400
/** The most movers a mode describes. */
const MOST_MOVERS = 5
/** How many distinct boxes make an element travel: one is a place it stays, two a change at once. */
const TRAVEL_BOXES = 3
/** How many distinct states make an element change. */
const CHANGE_STATES = 2
/** The controls a `press` takes the first of, in document order, when the probe names none. */
const CONTROLS = 'summary, button, [role="button"]'
/** The triggers a probe may name. */
const TRIGGERS = ["enter", "press"]
/** What the page's `checkVisibility` is asked, so that opacity, visibility and skipped content count as hidden. */
const VISIBILITY = { opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }
/** How many steps a pixel is rounded to: half a pixel. */
const LENGTH_STEPS = 2
/** How many steps an opacity is rounded to: a hundredth. */
const OPACITY_STEPS = 100

/**
 * One snapshot of the watched elements, evaluated inside the page: for each, in order, its box in document
 * coordinates, its own computed opacity, whether it is shown, and with `named` how it is described; `null` for an
 * element that is no longer in the document.
 */
const snapshotIn = ({ elements, named, visibility, lengthSteps, opacitySteps }) => {
  const round = (value, steps) => Math.round(value * steps) / steps
  return elements.map((element) => {
    if (!element.isConnected) return null
    const rect = element.getBoundingClientRect()
    const x = round(rect.x + window.scrollX, lengthSteps)
    const y = round(rect.y + window.scrollY, lengthSteps)
    const width = round(rect.width, lengthSteps)
    const height = round(rect.height, lengthSteps)
    const opacity = round(Number.parseFloat(getComputedStyle(element).opacity), opacitySteps)
    const shown = element.checkVisibility(visibility) && width > 0 && height > 0
    const tag = element.localName
    const mark = element.id !== "" ? `#${element.id}` : element.classList.length > 0 ? `.${element.classList[0]}` : ""
    return { x, y, width, height, opacity, shown, ...(named && { name: `${tag}${mark}` }) }
  })
}

/** The state of an element in a snapshot: its box and its opacity. */
const stateOf = ({ x, y, width, height, opacity }) => JSON.stringify([x, y, width, height, opacity])

/** The box of an element in a snapshot. */
const boxOf = ({ x, y, width, height }) => JSON.stringify([x, y, width, height])

/**
 * One mode's counts from the snapshots taken of it: pure, exported for the test. `snapshots` holds one list for each
 * time the page was looked at, each with one entry for each watched element in order: `{ x, y, width, height, opacity,
 * shown }`, the first also with the `name` of the element. The counts are `watched`, how many elements; `changed`,
 * how many had at least two distinct states (a box and an opacity); `travelled`, how many had at least three distinct
 * boxes; `hidden`, how many are not shown in the last snapshot; and `movers`, the names of up to five of the elements
 * that travelled, in document order.
 */
export function modeOf(snapshots) {
  const [first = [], last = []] = [snapshots[0], snapshots.at(-1)]
  const travelling = []
  let changed = 0
  first.forEach((element, at) => {
    const own = snapshots.map((snapshot) => snapshot[at])
    if (new Set(own.map(stateOf)).size >= CHANGE_STATES) changed += 1
    if (new Set(own.map(boxOf)).size >= TRAVEL_BOXES) travelling.push(element.name)
  })
  return {
    watched: first.length,
    changed,
    travelled: travelling.length,
    hidden: last.filter((element) => !element.shown).length,
    movers: travelling.slice(0, MOST_MOVERS),
  }
}

/** The snapshot of the watched elements; one that left the document keeps its last box and opacity and is not shown. */
async function snapshotOf(page, elements, previous) {
  const taken = await page.evaluate(snapshotIn, {
    elements,
    named: previous === undefined,
    visibility: VISIBILITY,
    lengthSteps: LENGTH_STEPS,
    opacitySteps: OPACITY_STEPS,
  })
  return taken.map((now, at) => now ?? { ...previous[at], shown: false })
}

/**
 * The snapshot of the watched elements once they are at rest: two snapshots `REST_PAUSE_MS` apart that hold the same
 * states, or the last one taken when `REST_MOST_MS` have passed. A page may still be on its way to the state its
 * motion starts from when it has loaded, such as cards a script hides with a transition, and a trigger set off then
 * shows none of the motion a visitor gets.
 */
async function atRest(page, elements) {
  const start = performance.now()
  let last = await snapshotOf(page, elements)
  for (;;) {
    await delay(REST_PAUSE_MS)
    const taken = await snapshotOf(page, elements, last)
    const now = taken.map((element, at) => ({ ...element, name: last[at].name }))
    const same = now.every((element, at) => stateOf(element) === stateOf(last[at]))
    if (same || performance.now() - start >= REST_MOST_MS) return now
    last = now
  }
}

/** Takes a snapshot about every `SNAPSHOT_MS` for `SAMPLE_MS` and gives them all, the first one included. */
async function sampling(page, elements, first, trigger) {
  const snapshots = [first]
  await trigger()
  const start = performance.now()
  for (;;) {
    const at = performance.now()
    snapshots.push(await snapshotOf(page, elements, snapshots.at(-1)))
    if (at - start >= SAMPLE_MS) return snapshots
    const rest = SNAPSHOT_MS - (performance.now() - at)
    if (rest > 0) await delay(rest)
  }
}

/** Opens a context for one mode: it reaches the origin of the served `address` only. */
function openMode(browser, address, mode) {
  return openContext(browser, new URL(address).origin, {
    viewport: VIEWPORT,
    colorScheme: SCHEME,
    ...MODE_OPTIONS[mode],
  })
}

/** Loads the page in the context and waits for it: its load, its fonts and two frames, or with scripts off a pause. */
async function load(context, url, mode) {
  const page = await context.newPage()
  page.setDefaultTimeout(LOAD_MS)
  const response = await page.goto(url, { waitUntil: "load", timeout: LOAD_MS })
  if (response && !response.ok()) throw new Error(`the page answered ${response.status()}`)
  if (mode === "plain") await delay(PLAIN_PAUSE_MS)
  else await page.evaluate(settleIn, true)
  return page
}

/** The element of a handle, or nothing when the handle holds none. */
const elementOf = (handle) => handle.asElement()

/** Probes one page in one mode: `modeOf` of what it did, or `{ notRun }`. Closes the context it opens. */
async function probeMode(browser, address, url, mode, { within, trigger, control }) {
  let context
  try {
    context = await openMode(browser, address, mode)
    const page = await load(context, url, mode)
    const section = elementOf(await page.evaluateHandle((selector) => document.querySelector(selector), within))
    if (section === null) return { notRun: `no element matches ${within}` }
    const elements = await section.evaluateHandle(
      (root, most) => [root, ...root.querySelectorAll("*")].slice(0, most),
      MOST_WATCHED,
    )
    const scrollTo = (element) =>
      element.evaluate((one) => one.scrollIntoView({ block: "center", behavior: "instant" }))
    if (trigger === "enter") {
      const first = await atRest(page, elements)
      return modeOf(await sampling(page, elements, first, () => scrollTo(section)))
    }
    const pressed = elementOf(
      await section.evaluateHandle((root, selector) => root.querySelector(selector), control ?? CONTROLS),
    )
    if (pressed === null) return { notRun: `no control to press in ${within}` }
    await scrollTo(pressed)
    const box = await pressed.boundingBox()
    if (box === null) return { notRun: `the control in ${within} has no box to press` }
    const first = await atRest(page, elements)
    const press = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    return modeOf(await sampling(page, elements, first, press))
  } catch (error) {
    return { notRun: firstLine(error.message ?? String(error)) }
  } finally {
    await context?.close().catch(() => {})
  }
}

/**
 * What moves in `page` of `directory` once the probe's trigger is set off, in each mode:
 * `{ motion: Mode, reduced: Mode, plain: Mode }`, or `{ notRun: reason }` when the directory could not be served or
 * the browser did not open. A Mode is `{ watched, changed, travelled, hidden, movers }` or `{ notRun: reason }`.
 *
 * `browser` is the `browser` of what `openBrowser` gives. `probe` is `{ within, trigger, control? }`: `within` is a
 * CSS selector of one section; `trigger` is `"enter"`, the section scrolled into the middle of the window, or
 * `"press"`, a control inside it pressed with the page's mouse, `control` being the selector of the control, by
 * default the first `summary`, `button` or `[role="button"]` in the section. The elements of the section, at most 400,
 * are looked at about every 16 ms for 2 seconds after the trigger, which is set off once they are at rest. The directory is served for the call only, and
 * nothing in it is written or removed.
 */
export async function motionOf(browser, directory, page, probe) {
  if (!TRIGGERS.includes(probe.trigger)) throw new Error(`not a trigger: ${probe.trigger}`)
  if (!browser) return { notRun: NO_BROWSER }
  try {
    return await serving(directory, async (address) => {
      const modes = {}
      for (const mode of MODES) modes[mode] = await probeMode(browser, address, `${address}${page}`, mode, probe)
      return modes
    })
  } catch (error) {
    return { notRun: `the directory could not be served: ${firstLine(error.message ?? String(error))}` }
  }
}
