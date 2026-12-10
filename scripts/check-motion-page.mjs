/** What `check-motion.mjs` does in the browser: how a file is loaded, how a trigger is performed and what is sampled. */
import { setTimeout as delay } from "node:timers/promises"
import { describeSections, installSampler, lookAtContent } from "./check-motion-sampler.mjs"
import {
  PROPERTIES,
  TEXT,
  VIEW,
  VIEWPORT_FRAME,
  VIEW_PROPERTIES,
  parseDrag,
  withViewFields,
} from "./check-motion-states.mjs"

/** The viewport every demo runs at. */
const VIEWPORT = { width: 1000, height: 700 }
/** The ways a file is loaded, with the words a line of output has for each. */
export const MODES = {
  motion: { words: "with motion allowed", options: { reducedMotion: "no-preference" } },
  reduced: { words: "under reduced motion", options: { reducedMotion: "reduce" } },
  plain: { words: "with scripts off", options: { javaScriptEnabled: false } },
}
/** The key of the registered symbol the sampler is kept under in the page, where no script of the page meets it. */
const HANDLE = "check-motion"
/** How many frames a state must stay the same for a motion to have ended. */
const STABLE_FRAMES = 15
/** The most frames sampled once something has changed. */
const MOST_FRAMES = 240
/** The most frames sampled while nothing has changed. */
const MOST_STILL_FRAMES = 120
/** The steps a `progress` scrolls through. */
const PROGRESS_STEPS = 24
/** The frames a `progress` waits after each step, for what the scroll drives to follow it. */
const SETTLE_FRAMES = 2
/** The most presses of Tab a `focus` makes to reach its control. */
const MOST_TABS = 40
/** The frames a `press` holds the button down. */
const HOLD_FRAMES = 10
/** The steps a `drag` moves the pointer in. */
const DRAG_STEPS = 10
/** How long one load of a demo may take before it is a failure. */
const LOAD_LIMIT_MS = 30_000
/** What a load that took too long is said to have failed at, when no step says more. */
const LATE = "it did not end"
/** The most characters of an element's words a sample keeps. */
const TEXT_LIMIT = 120
/** The wait between two looks at a page from outside it: with scripts off, or while a navigation replaces it. */
const POLL_MS = 50
/** How many looks in a row must agree, with no animation that ends still running. */
const STABLE_POLLS = 3
/** The most looks at the content of one demo. */
const MOST_POLLS = 100

/** Opens a context for one file in one mode: it reaches the fixture server only, and keeps the errors its pages raise. */
export async function openMode(browser, origin, mode) {
  const context = await browser.newContext({ viewport: VIEWPORT, serviceWorkers: "block", ...MODES[mode].options })
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  )
  const errors = new Set()
  context.on("console", (message) => {
    if (message.type() !== "error") return
    const from = message.text().startsWith("Failed to load resource") ? ` (${message.location().url})` : ""
    errors.add(`${message.text()}${from}`)
  })
  context.on("weberror", (webError) => errors.add(webError.error().message))
  return { context, errors }
}

/** Calls a step of the sampler in the document the page shows now. */
function call(page, step, ...args) {
  return page.evaluate(({ handle, step, args }) => window[Symbol.for(handle)][step](...args), {
    handle: HANDLE,
    step,
    args,
  })
}

/**
 * Loads a file in a fresh page of the context and gives what `run` makes of it; a load that takes too long fails.
 * `run` gets the page and the words the failure of a late load says, which a step may change for what it waits on.
 */
async function inPage({ context }, url, prepare, run) {
  const page = await context.newPage()
  const late = { words: LATE }
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${late.words} in ${LOAD_LIMIT_MS / 1000} s`)), LOAD_LIMIT_MS)
  })
  const loaded = (async () => {
    await prepare(page)
    const response = await page.goto(url)
    if (!response?.ok()) throw new Error(`the file answered ${response?.status()}`)
    return run(page, late)
  })()
  // What a page that was closed for being late rejects with has no one left to hear it.
  loaded.catch(() => {})
  try {
    return await Promise.race([loaded, limit])
  } finally {
    clearTimeout(timer)
    await page.close()
  }
}

/**
 * Presses the button on the control, does `during` while it is held, releases it, and samples through all of it.
 * With `fromRelease`, what was sampled while the button was held is forgotten: the samples are of what the page does
 * once the pointer has let go.
 */
async function hold(page, during, fromRelease = false) {
  const point = await call(page, "aim")
  await page.mouse.move(point.x, point.y)
  await call(page, "rest")
  await page.mouse.down()
  await during(point)
  await page.mouse.up()
  if (fromRelease) await call(page, "reset")
  return call(page, "finish")
}

/**
 * Presses the control, a link, and gives the samples of the page that arrives, from its first frame: the sampler
 * is in every document of the page. A call the navigation interrupts, or one that comes before the new document
 * has its sampler, says nothing of the demo and is made again; a press that brings no other page in the time of a
 * load fails, and so does a page that marks nothing to sample under the demo's name.
 */
async function route(page, late) {
  const point = await call(page, "aim")
  await page.mouse.move(point.x, point.y)
  const left = await call(page, "document")
  await page.mouse.down()
  await page.mouse.up()
  late.words = "its press led to no other page"
  for (;;) {
    try {
      if ((await call(page, "document")) !== left) {
        late.words = LATE
        await page.waitForLoadState("load")
        if ((await call(page, "watching")) === 0) break
        return await call(page, "finish", true)
      }
    } catch (error) {
      if (page.isClosed()) throw error
    }
    await delay(POLL_MS)
  }
  throw new Error(`the page its press led to, ${new URL(page.url()).pathname}, marks no data-watch under its name`)
}

/** How each trigger is performed; every one gives a list of samples for each watched element. */
const PERFORM = {
  load: (page) => call(page, "finish", true),
  time: async (page) => {
    await call(page, "reset")
    return call(page, "finish")
  },
  enter: (page) => call(page, "enter"),
  progress: (page) => call(page, "progress", PROGRESS_STEPS),
  hover: async (page) => {
    await page.mouse.move(0, 0)
    const point = await call(page, "aim")
    await page.mouse.move(point.x, point.y)
    return call(page, "finish")
  },
  focus: async (page) => {
    await call(page, "rest")
    for (let presses = 0; presses < MOST_TABS; presses += 1) {
      await page.keyboard.press("Tab")
      if (await call(page, "focused")) return call(page, "finish")
    }
    throw new Error(`Tab did not reach its control in ${MOST_TABS} presses`)
  },
  press: (page) => hold(page, () => call(page, "frames", HOLD_FRAMES)),
  drag: (page, { demo, fromRelease }) =>
    hold(
      page,
      async (point) => {
        const { dx, dy } = parseDrag(demo.drag)
        for (let step = 1; step <= DRAG_STEPS; step += 1) {
          await page.mouse.move(point.x + (dx * step) / DRAG_STEPS, point.y + (dy * step) / DRAG_STEPS)
          await call(page, "frames", 1)
        }
      },
      fromRelease,
    ),
  route: (page, { late }) => route(page, late),
}

/** The sections of a file, read with scripts off: the marks are the file's own, not what a script adds. */
export function sectionsOf(session, url) {
  return inPage(
    session,
    url,
    () => {},
    (page) => page.evaluate(describeSections),
  )
}

/**
 * Loads a file afresh, performs the trigger of one demo and gives the samples of its watched elements, each with
 * the two fields of the document's view transition. With `fromRelease`, a drag gives only what follows the
 * release: while the pointer holds an element, the element goes where the reader takes it, which is no motion of
 * the page.
 */
export async function sample(session, url, demo, fromRelease = false) {
  const config = {
    handle: HANDLE,
    entry: demo.name,
    viewportFrame: demo.frame === VIEWPORT_FRAME,
    properties: PROPERTIES,
    text: TEXT,
    textLimit: TEXT_LIMIT,
    view: VIEW,
    viewProperties: VIEW_PROPERTIES,
    stable: STABLE_FRAMES,
    most: MOST_FRAMES,
    mostStill: MOST_STILL_FRAMES,
    settle: SETTLE_FRAMES,
  }
  const watched = await inPage(
    session,
    url,
    (page) => page.addInitScript(installSampler, config),
    (page, late) => PERFORM[demo.trigger](page, { demo, fromRelease, late }),
  )
  return watched.map(withViewFields)
}

/** Loads a file afresh with scripts off and gives how the content of one demo shows once it rests in the viewport. */
export function content(session, url, demo) {
  return inPage(
    session,
    url,
    () => {},
    async (page) => {
      let look
      let last
      let same = 0
      for (let looks = 0; looks < MOST_POLLS && (same < STABLE_POLLS || look.busy); looks += 1) {
        if (looks > 0) await delay(POLL_MS)
        look = await page.evaluate(lookAtContent, { entry: demo.name, scroll: looks === 0 })
        const key = JSON.stringify(look.facts)
        same = key === last ? same + 1 : 1
        last = key
      }
      return look.facts
    },
  )
}
