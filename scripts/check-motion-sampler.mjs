/**
 * What `check-motion.mjs` runs in the page. Each function is sent to the browser as its own text, so it closes
 * over nothing of this module: what it needs comes as its argument.
 */

/**
 * Runs in every document of the page before its scripts. It samples the watched elements of one demo at every
 * animation frame from the first, and holds the steps of a trigger that need no pointer or key.
 */
export function installSampler({
  handle,
  entry,
  viewportFrame,
  properties,
  text,
  textLimit,
  view,
  viewProperties,
  stable,
  most,
  mostStill,
  settle,
}) {
  const born = Math.random()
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
  // A view transition shows in no element: its pseudo-elements, which its animations name, are read off the document.
  const viewNow = () =>
    [...new Set(document.getAnimations().map((animation) => animation.effect?.pseudoElement))]
      .filter((pseudo) => pseudo?.startsWith("::view-transition"))
      .sort()
      .map((pseudo) => {
        const style = getComputedStyle(document.documentElement, pseudo)
        return [pseudo, Object.fromEntries(viewProperties.map((name) => [name, style.getPropertyValue(name)]))]
      })
  const statesNow = () => {
    const elements = watched()
    const seen = elements.length > 0 ? viewNow() : []
    return elements.map((element) => ({ ...stateOf(element), [view]: seen }))
  }

  let lists = []
  let last
  let taken = 0
  let changed = false
  let same = 0
  let running = true
  const waits = new Set()
  const take = () => {
    const states = statesNow()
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
    /** A number that tells this document from the one a navigation puts in its place. */
    document: () => born,
    /** How many elements of the demo this document holds to sample. */
    watching: () => watched().length,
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
        statesNow().forEach((state, index) => samples[index]?.push(state))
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

/** The sections of a file as their marks describe them. */
export function describeSections() {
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
 * How the content of a demo shows now, and whether an animation that ends is still running. With `scroll` it
 * first brings the content to the middle of the viewport.
 */
export function lookAtContent({ entry, scroll }) {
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
