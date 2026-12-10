/** What `check-motion.mjs` does in the browser: how a file is loaded, how a trigger is performed and what is sampled. */
import { setTimeout as delay } from "node:timers/promises"
import { PROPERTIES, TEXT, VIEWPORT_FRAME, parseDrag } from "./check-motion-states.mjs"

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
/** The most characters of an element's words a sample keeps. */
const TEXT_LIMIT = 120
/** The wait between two looks at a page with scripts off: it runs no frame callback to wait on. */
const POLL_MS = 50
/** How many looks in a row must agree, with no animation that ends still running. */
const STABLE_POLLS = 3
/** The most looks at the content of one demo. */
const MOST_POLLS = 100

/**
 * Runs in the page before its scripts, so it closes over nothing of this module. It samples the watched elements of
 * one demo at every animation frame from the first, and holds the steps of a trigger that need no pointer or key.
 */
export function installSampler({
  handle,
  entry,
  viewportFrame,
  properties,
  text,
  textLimit,
  stable,
  most,
  mostStill,
  settle,
}) {
  const section = () => [...document.querySelectorAll("[data-entry]")].find((found) => found.dataset.entry === entry)
  const watched = () => [...(section()?.querySelectorAll("[data-watch]") ?? [])]
  const control = () => section().querySelector("[data-control]") ?? watched()[0]
  const frame = () => new Promise((done) => requestAnimationFrame(done))
  const half = (value) => Math.round(value * 2) / 2
  // An element with no box has no place: the scroll offset must not give it one.
  const stateOf = (element) => {
    const rect = element.getBoundingClientRect()
    const fixed = viewportFrame || element.getClientRects().length === 0
    const style = getComputedStyle(element)
    const state = {
      x: half(rect.left + (fixed ? 0 : scrollX)),
      y: half(rect.top + (fixed ? 0 : scrollY)),
      width: half(rect.width),
      height: half(rect.height),
    }
    for (const property of properties) state[property] = style.getPropertyValue(property)
    state[text] = element.textContent.trim().slice(0, textLimit)
    return state
  }

  let lists = []
  let last
  let taken = 0
  let changed = false
  let same = 0
  let running = true
  const waits = new Set()
  const take = () => {
    const states = watched().map(stateOf)
    if (states.length === 0 && lists.length === 0) return
    const key = JSON.stringify(states)
    if (last !== undefined && key !== last) {
      changed = true
      same = 0
    } else same += 1
    last = key
    states.forEach((state, index) => (lists[index] ??= []).push(state))
    taken += 1
  }
  const loop = () => {
    take()
    for (const wait of [...waits]) wait()
    if (running) requestAnimationFrame(loop)
  }
  const until = (done) =>
    new Promise((resolve) => {
      const wait = () => {
        if (!done()) return
        waits.delete(wait)
        resolve()
      }
      waits.add(wait)
      wait()
    })

  const api = {
    /** Forgets what was sampled: the state now is the first sample of what follows. */
    reset() {
      lists = []
      last = undefined
      taken = 0
      changed = false
      same = 0
      take()
    },
    /** Waits the number of frames. */
    async frames(count) {
      for (let passed = 0; passed < count; passed += 1) await frame()
    },
    /**
     * Waits until the watched elements rest, so that what the load or an earlier step set off is not taken for
     * the trigger's, and forgets what was sampled till then.
     */
    async rest() {
      const from = taken
      await until(() => taken - from >= (same >= stable ? stable : mostStill))
      api.reset()
    },
    /** The samples, once the state has stayed the same after a change, or after the most frames; then sampling ends. */
    async finish(fromFirst) {
      const from = fromFirst ? 0 : taken
      await until(() => (changed && same >= stable) || taken - from >= (changed ? most : mostStill))
      running = false
      return lists
    },
    /** The trigger `enter`: the first watched element comes to the middle of the viewport at once. */
    async enter() {
      await api.rest()
      watched()[0].scrollIntoView({ block: "center", behavior: "instant" })
      return api.finish()
    },
    /** The trigger `progress`: the section crosses the viewport in equal steps at once, with one sample a step. */
    async progress(steps) {
      await api.rest()
      const box = section().getBoundingClientRect()
      const from = box.top + scrollY - innerHeight
      const to = box.bottom + scrollY
      const samples = watched().map(() => [])
      for (let step = 0; step <= steps; step += 1) {
        scrollTo({ top: Math.round(from + ((to - from) * step) / steps), behavior: "instant" })
        await api.frames(settle)
        watched().forEach((element, index) => samples[index]?.push(stateOf(element)))
      }
      return samples
    },
    /** Brings the control into the viewport, waits for the watched elements to rest and gives the control's center. */
    async aim() {
      control().scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })
      await api.rest()
      const rect = control().getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    },
    /** Whether the control has the focus. */
    focused: () => document.activeElement === control(),
  }
  window[Symbol.for(handle)] = api
  requestAnimationFrame(loop)
}

/** Runs in the page: the sections of a file as their marks describe them. */
function describeSections() {
  return [...document.querySelectorAll("[data-entry]")].map((section) => ({
    name: section.getAttribute("data-entry"),
    trigger: section.getAttribute("data-trigger"),
    drag: section.getAttribute("data-drag"),
    frame: section.getAttribute("data-frame"),
    reduced: section.getAttribute("data-reduced"),
    moves: section.getAttribute("data-moves"),
    watched: section.querySelectorAll("[data-watch]").length,
    controls: section.querySelectorAll("[data-control]").length,
  }))
}

/**
 * Runs in the page: how the content of a demo shows now, and whether an animation that ends is still running.
 * With `scroll` it first brings the content to the middle of the viewport.
 */
function lookAtContent({ entry, scroll }) {
  const section = [...document.querySelectorAll("[data-entry]")].find((found) => found.dataset.entry === entry)
  const marked = [...section.querySelectorAll("[data-read]")]
  const elements = marked.length > 0 ? marked : [...section.querySelectorAll("[data-watch]")]
  if (scroll) elements[0]?.scrollIntoView({ block: "center", behavior: "instant" })
  const busy = document
    .getAnimations()
    .some(
      (animation) =>
        animation.timeline === document.timeline &&
        animation.playState === "running" &&
        Number.isFinite(animation.effect?.getComputedTiming().endTime),
    )
  const facts = elements.map((element) => {
    const rect = element.getBoundingClientRect()
    return {
      visible: element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      hasArea: rect.width > 0 && rect.height > 0,
      clipPath: getComputedStyle(element).getPropertyValue("clip-path"),
    }
  })
  return { busy, facts }
}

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

/** Calls a step of the sampler in the page. */
function call(page, step, ...args) {
  return page.evaluate(({ handle, step, args }) => window[Symbol.for(handle)][step](...args), {
    handle: HANDLE,
    step,
    args,
  })
}

/** Loads a file in a fresh page of the context and gives what `run` makes of it; a load that takes too long fails. */
async function inPage({ context }, url, prepare, run) {
  const page = await context.newPage()
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`it did not end in ${LOAD_LIMIT_MS / 1000} s`)), LOAD_LIMIT_MS)
  })
  const loaded = (async () => {
    await prepare(page)
    const response = await page.goto(url)
    if (!response?.ok()) throw new Error(`the file answered ${response?.status()}`)
    return run(page)
  })()
  // What a page that was closed for being late rejects with has no one left to hear it.
  loaded.catch(() => {})
  try {
    return await Promise.race([loaded, late])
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
  drag: (page, demo, fromRelease) =>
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
 * Loads a file afresh, performs the trigger of one demo and gives the samples of its watched elements. With
 * `fromRelease`, a drag gives only what follows the release: while the pointer holds an element, the element goes
 * where the reader takes it, which is no motion of the page.
 */
export function sample(session, url, demo, fromRelease = false) {
  const config = {
    handle: HANDLE,
    entry: demo.name,
    viewportFrame: demo.frame === VIEWPORT_FRAME,
    properties: PROPERTIES,
    text: TEXT,
    textLimit: TEXT_LIMIT,
    stable: STABLE_FRAMES,
    most: MOST_FRAMES,
    mostStill: MOST_STILL_FRAMES,
    settle: SETTLE_FRAMES,
  }
  return inPage(
    session,
    url,
    (page) => page.addInitScript(installSampler, config),
    (page) => PERFORM[demo.trigger](page, demo, fromRelease),
  )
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
