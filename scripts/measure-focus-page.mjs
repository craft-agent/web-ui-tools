/**
 * The functions the oracle evaluates inside a page. Each stands alone: the browser is given its text, so it may name
 * nothing of this module.
 */

/** Waits for two animation frames, and for the page's fonts first when `fonts` is true. */
export const settleIn = async (fonts) => {
  if (fonts) await document.fonts.ready
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
}

/** The scroll position of the page: `[x, y]`. */
export const scrollIn = () => [window.scrollX, window.scrollY]

/** Takes focus away from the element that was read last, the last of `list`. */
export const blurLastIn = (list) => list[list.length - 1].blur()

/**
 * Reads the deep active element (down through shadow roots) and tells how the walk goes on: `{ end: "left" }` when
 * focus left the document, `{ end: "returned" }` at the first stop again, `{ repeat: true }` when a frame, or a
 * media element with `controls` (whose own controls are a closed tree), the walk is in still holds focus, else
 * `{ stop }` with the stop's description and the scroll position, after the element is added to `list`, which keeps
 * every element of the walk.
 */
export const readStopIn = (list) => {
  const FRAMES = ["iframe", "frame", "object", "embed"]
  const MEDIA = ["audio", "video"]
  const NOT_TEXT = ["checkbox", "radio", "button", "submit", "reset", "image", "file", "range", "color", "hidden"]
  const MARKUP_MAX = 200
  const escaped = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
  let element = document.activeElement
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement
  if (!element || element === document.body || element === document.documentElement) return { end: "left" }
  const tag = element.localName
  const frame = FRAMES.includes(tag)
  const media = !frame && MEDIA.includes(tag) && element.hasAttribute("controls")
  if ((frame || media) && element === list[list.length - 1]) return { repeat: true }
  if (element === list[0]) return { end: "returned" }
  const text = tag === "textarea" || (tag === "input" && !NOT_TEXT.includes(element.type)) || element.isContentEditable
  const attributes = Array.from(element.attributes, (one) => ` ${one.name}="${escaped(one.value)}"`).join("")
  const segments = []
  let parts = []
  let node = element
  while (node) {
    const parent = node.parentNode
    if (!parent) break
    parts.unshift(`${node.localName}:nth-child(${Array.prototype.indexOf.call(parent.children, node) + 1})`)
    if (parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      segments.unshift(parts.join(" > "))
      parts = []
      node = parent.host
    } else node = parent
  }
  segments.unshift(parts.join(" > "))
  const rect = element.getBoundingClientRect()
  const stop = {
    index: list.length,
    id: element.getAttribute("id") ?? "",
    markup: `<${tag}${attributes}>`.slice(0, MARKUP_MAX),
    path: segments.join(" >>> "),
    kind: frame ? "frame" : media ? "media" : text ? "text" : "plain",
    rect: [rect.x, rect.y, rect.width, rect.height].map(Math.round),
    scroll: [window.scrollX, window.scrollY],
  }
  list.push(element)
  return { stop }
}

/**
 * Resolves each selector of `selectors`, joined by ` >>> ` for shadow trees: the first part in the document, each
 * next in the shadow root of every element the part before matched. Gives, for each, `named`, how many elements the
 * whole names (null when a part is not a valid selector, or the selector is no text), and `stops`, the indexes in
 * `list` of the elements among them.
 */
export const resolveIn = ([list, selectors]) =>
  selectors.map((selector) => {
    if (typeof selector !== "string") return { named: null, stops: [] }
    const parts = selector.split(" >>> ")
    try {
      for (const part of parts) document.createDocumentFragment().querySelector(part)
    } catch {
      return { named: null, stops: [] }
    }
    let scope = [document]
    let found = new Set()
    for (const part of parts) {
      found = new Set()
      for (const root of scope) for (const one of root.querySelectorAll(part)) found.add(one)
      scope = [...found].map((one) => one.shadowRoot).filter((root) => root !== null)
    }
    return { named: found.size, stops: list.flatMap((one, at) => (found.has(one) ? [at] : [])) }
  })
