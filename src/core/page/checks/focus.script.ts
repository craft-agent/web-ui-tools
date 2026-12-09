import { SELECTOR_OF, TAG_OF } from "./scripts"

/** How many presses of Tab a walk makes at most. */
export const MAX_PRESSES = 120
/** How many stops a walk visits at most: a new stop that arrives after that many is left unvisited and ends the walk. */
export const MAX_STOPS = 60
/** How many stops that show no change a walk names before counting the rest. */
export const MAX_MISSING = 20

/** How much around a stop its reading holds, as the numbers of elements it takes of each kind. */
const WATCHED = {
  inside: 15,
  following: 4,
  followingInside: 4,
  labels: 2,
  labelInside: 4,
  ancestors: 3,
}
/** The properties whose computed values a reading holds as they are. */
const PAINTED = [
  "display",
  "visibility",
  "opacity",
  "transform",
  "filter",
  "clipPath",
  "boxShadow",
  "backgroundColor",
  "backgroundImage",
  "color",
  "fill",
  "stroke",
  "strokeWidth",
  "fontWeight",
]
/** The sides of a box, as the names of the properties of its borders spell them. */
const SIDES = ["Top", "Right", "Bottom", "Left"]
/** The types of an `input` that take no text, so whose caret never shows where the focus is. */
const NON_TEXT_INPUTS = ["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]
/** The key under which a walk keeps its state on the page's window between presses. */
const STATE_KEY = "page-check.focus"

/**
 * The script run after each press of Tab; it takes no argument. It reads what paints on a stop, takes focus away from
 * it and reads again, and keeps its state on the window until the walk ends, when it removes it, takes focus away
 * from whatever holds it and scrolls the page back. A press that does not end the walk gives `{}`. The transitions it
 * finishes are those of the document and of each open shadow tree a watched element is in, since the document's own
 * list leaves out those inside shadow trees.
 */
export const FOCUS_SCRIPT = `() => {
  ${SELECTOR_OF}
  ${TAG_OF}
  const key = Symbol.for(${JSON.stringify(STATE_KEY)})
  const painted = ${JSON.stringify(PAINTED)}
  const sides = ${JSON.stringify(SIDES)}
  const nonText = ${JSON.stringify(NON_TEXT_INPUTS)}
  const heldBy = () => {
    let held = document.activeElement
    while (held && held.shadowRoot && held.shadowRoot.activeElement) held = held.shadowRoot.activeElement
    return held
  }
  const parentOf = (element) => {
    if (element.parentElement) return element.parentElement
    const root = element.getRootNode()
    return root instanceof ShadowRoot ? root.host : null
  }
  const inside = (element, count) => {
    const found = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT)
    while (found.length < count && walker.nextNode()) found.push(walker.currentNode)
    return found
  }
  const watchedBy = (stop) => {
    const watched = new Set([stop, ...inside(stop, ${WATCHED.inside})])
    let following = stop.nextElementSibling
    for (let count = 0; following && count < ${WATCHED.following}; count += 1, following = following.nextElementSibling) {
      watched.add(following)
      for (const element of inside(following, ${WATCHED.followingInside})) watched.add(element)
    }
    const labels = stop.labels ? Array.from(stop.labels).slice(0, ${WATCHED.labels}) : []
    for (const label of labels) {
      watched.add(label)
      for (const element of inside(label, ${WATCHED.labelInside})) watched.add(element)
    }
    let ancestor = parentOf(stop)
    for (let count = 0; ancestor && count < ${WATCHED.ancestors}; count += 1, ancestor = parentOf(ancestor)) {
      if (ancestor === document.body || ancestor === document.documentElement) break
      watched.add(ancestor)
    }
    return [...watched]
  }
  const readOne = (element, pseudo) => {
    const style = getComputedStyle(element, pseudo)
    const reading = []
    if (pseudo) {
      if (style.content === "none" || style.content === "normal") return null
    } else {
      const box = element.getBoundingClientRect()
      reading.push(Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height))
    }
    for (const name of painted) reading.push(style[name])
    const outlined = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
    reading.push(outlined ? [style.outlineStyle, style.outlineWidth, style.outlineColor, style.outlineOffset] : "none")
    for (const side of sides) {
      const drawn = style["border" + side + "Style"] !== "none" && parseFloat(style["border" + side + "Width"]) > 0
      reading.push(drawn ? [style["border" + side + "Style"], style["border" + side + "Width"], style["border" + side + "Color"]] : "none")
    }
    const decorated = style.textDecorationLine !== "none"
    reading.push(decorated ? [style.textDecorationLine, style.textDecorationStyle, style.textDecorationColor, style.textDecorationThickness] : "none")
    return reading
  }
  const readAll = (elements) =>
    JSON.stringify(elements.map((element) => [readOne(element), readOne(element, "::before"), readOne(element, "::after")]))
  const finishTransitions = (elements) => {
    const roots = new Set([document, ...elements.map((element) => element.getRootNode())])
    for (const root of roots) {
      for (const animation of root.getAnimations()) {
        if (!(animation instanceof CSSTransition)) continue
        try {
          animation.finish()
        } catch (error) {}
      }
    }
  }
  const takesText = (element) =>
    (element.localName === "input" && !nonText.includes(element.type)) ||
    element.localName === "textarea" ||
    element.isContentEditable === true

  let state = window[key]
  if (!state) {
    state = { x: window.scrollX, y: window.scrollY, presses: 0, stops: 0, seen: new Set(), missing: [], more: 0 }
    window[key] = state
  }
  state.presses += 1
  const stop = heldBy()
  let end = null
  if (!stop || stop === document.body || stop === document.documentElement) {
    end = "left"
  } else if (stop.localName !== "iframe" && stop.localName !== "frame") {
    if (state.seen.has(stop)) {
      end = "wrapped"
    } else if (state.stops >= ${MAX_STOPS}) {
      end = "limit"
    } else {
      state.seen.add(stop)
      state.stops += 1
      if (takesText(stop)) {
        stop.blur()
      } else {
        const watched = watchedBy(stop)
        finishTransitions(watched)
        const held = readAll(watched)
        stop.blur()
        finishTransitions(watched)
        if (readAll(watched) === held) {
          if (state.missing.length < ${MAX_MISSING}) state.missing.push({ selector: selectorOf(stop), markup: tagOf(stop) })
          else state.more += 1
        }
      }
    }
  }
  if (end === null && state.presses >= ${MAX_PRESSES}) end = "limit"
  if (end === null) return {}
  const last = heldBy()
  if (last) last.blur()
  window.scrollTo({ left: state.x, top: state.y, behavior: "instant" })
  delete window[key]
  return { done: true, end, stops: state.stops, missing: state.missing, more: state.more }
}`
