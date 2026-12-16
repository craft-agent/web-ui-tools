/**
 * The functions the overflow oracle evaluates inside a page. Each stands alone: the browser is given its text, so it
 * may name nothing of this module. None reads a width of the page or of an element: the oracle asks where the visual
 * viewport is, and moves the page with input.
 */

/** Where the visual viewport is at the start: `[left, top, scale]`, in pixels of the page and as a factor. */
export const startIn = () => {
  const view = window.visualViewport
  return [view.pageLeft, view.pageTop, view.scale]
}

/**
 * The `content` of the page's viewport tag, as markup: the last `meta[name=viewport]` of the loaded page, as the
 * browser reads it, `""` for a tag with no content, and null when there is none.
 */
export const viewportTagIn = () => {
  const tags = document.querySelectorAll('meta[name="viewport" i]')
  return tags.length === 0 ? null : (tags[tags.length - 1].getAttribute("content") ?? "")
}

/** Waits for the next animation frame and gives the left of the visual viewport in it. */
export const frameLeftIn = () =>
  new Promise((done) => requestAnimationFrame(() => done(window.visualViewport.pageLeft)))

/**
 * What a script can reach: scrolls the page far to the right, reads where the visual viewport is, scrolls far to the
 * left, reads again, and puts the page back to the `[left, top]` it started at. Gives `[left, right]`, how far each
 * went from `left`, signed. The scrolls are instant, whatever the page's CSS says of smooth scrolling.
 */
export const reachIn = async ([left, top]) => {
  const FAR = 100000
  const frame = () => new Promise((done) => requestAnimationFrame(done))
  const go = async (to) => {
    window.scrollTo({ left: to, top, behavior: "instant" })
    await frame()
    return window.visualViewport.pageLeft
  }
  const right = await go(FAR)
  const leftmost = await go(-FAR)
  await go(left)
  return [leftmost - left, right - left]
}

/**
 * Resolves each selector of `selectors`, joined by ` >>> ` for shadow trees (the first part in the document, each
 * next in the shadow root of every element the part before matched) against the element that causes the overflow:
 * the one whose id is `causeId`, or, when that is null, the one the page's `window.measureAdded` holds. Gives
 * `{ known, placed, matches }`: whether the cause was found, whether an added cause found its place, and for each
 * selector `{ named, itself, up, inside, page }`: how many elements it names (null when a part is not a valid
 * selector, or the selector is no text), whether the cause is one of them, how many levels above the cause the
 * nearest named ancestor below the body is (null when none), whether a named element is inside the cause, and
 * whether a named element is the body or the root element.
 */
export const resolveIn = ([causeId, selectors]) => {
  const added = window.measureAdded
  const cause = causeId === null ? (added?.element ?? null) : document.getElementById(causeId)
  const parentOf = (node) => {
    const parent = node.parentNode
    if (parent === null || parent.nodeType === Node.DOCUMENT_NODE) return null
    return parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE ? (parent.host ?? null) : parent
  }
  const named = (selector) => {
    if (typeof selector !== "string") return null
    const parts = selector.split(" >>> ")
    try {
      for (const part of parts) document.createDocumentFragment().querySelector(part)
    } catch {
      return null
    }
    let scope = [document]
    let found = new Set()
    for (const part of parts) {
      found = new Set()
      for (const root of scope) for (const one of root.querySelectorAll(part)) found.add(one)
      scope = [...found].map((one) => one.shadowRoot).filter((root) => root !== null)
    }
    return found
  }
  const matches = selectors.map((selector) => {
    const found = named(selector)
    if (found === null) return { named: null, itself: false, up: null, inside: false, page: false }
    const ups = []
    let inside = false
    if (cause !== null) {
      let levels = 1
      for (let node = parentOf(cause); node !== null; node = parentOf(node), levels += 1)
        if (found.has(node) && node !== document.body && node !== document.documentElement) ups.push(levels)
      for (const one of found) {
        for (let node = parentOf(one); node !== null && !inside; node = parentOf(node)) inside = node === cause
        if (inside) break
      }
    }
    return {
      named: found.size,
      itself: cause !== null && found.has(cause),
      up: ups.length > 0 ? Math.min(...ups) : null,
      inside,
      page: found.has(document.body) || found.has(document.documentElement),
    }
  })
  return { known: cause !== null, placed: added?.placed === true, matches }
}
