/** The parts of `check-motion.mjs` that need no browser: what a list of samples holds, and the verdicts on it. */

/** The ways a demo may be set off. */
export const TRIGGERS = ["enter", "progress", "hover", "focus", "press", "drag", "load", "time", "route"]
/** The computed properties a sample reads beside the rectangle. */
export const PROPERTIES = [
  "opacity",
  "transform",
  "translate",
  "scale",
  "rotate",
  "clip-path",
  "filter",
  "background-color",
  "color",
  "stroke-dashoffset",
  "visibility",
  "background-size",
  "background-position",
  "box-shadow",
  "outline-color",
  "outline-offset",
  "border-top-color",
  "text-decoration-color",
  "fill",
  "stroke",
  "stroke-dasharray",
  "d",
  "offset-distance",
  "font-variation-settings",
  "font-weight",
  "letter-spacing",
]
/** The field of a sample that holds the words of an element: what a counter, a typed line or a swapped word changes. */
export const TEXT = "text"
/**
 * The field of a sample as the page gives it that holds what was read of a running view transition: for each of
 * its pseudo-elements, sorted, the name with the computed values of `VIEW_PROPERTIES`. A view transition shows in
 * no element's rectangle or style, so this is the document's, the same for every watched element of a frame.
 */
export const VIEW = "view-transition"
/** The field that holds what travels or changes shape in a view transition; `withViewFields` says how. */
export const VIEW_PLACE = "view-transition-place"
/** The field that holds what fades in a view transition. */
export const VIEW_FADE = "view-transition-fade"
/** What each field of a view transition holds of a pseudo-element; a value of `none` is left out. */
const VIEW_FIELDS = {
  [VIEW_PLACE]: ["transform", "width", "height", "clip-path", "translate", "scale", "rotate"],
  [VIEW_FADE]: ["opacity"],
}
/** The computed properties the page reads of each pseudo-element of a view transition. */
export const VIEW_PROPERTIES = Object.values(VIEW_FIELDS).flat()
/** The fields of a sample's rectangle. */
const RECTANGLE = ["x", "y", "width", "height"]
/** Every field of a sample: the state of an element, and of the document's view transition. */
const STATE = [...RECTANGLE, ...PROPERTIES, TEXT, VIEW_PLACE, VIEW_FADE]
/** The fields that say where an element is and what shape it has: its geometry. A path that morphs changes shape. */
const GEOMETRY = [
  ...RECTANGLE,
  "transform",
  "translate",
  "scale",
  "rotate",
  "clip-path",
  "d",
  "offset-distance",
  VIEW_PLACE,
]
/** The numbers of a 2D and of a 3D matrix that are lengths in pixels: where it moves its element to. */
const MATRIX_LENGTHS = { matrix: [4, 5], matrix3d: [12, 13, 14] }
/** How many steps a pixel is rounded to: half a pixel, as a rectangle is. */
const LENGTH_STEPS = 2
/** How many steps any other number is rounded to: a hundredth. */
const NUMBER_STEPS = 100
/** How many distinct states make a motion; two are a change at once. */
const MOTION_STATES = 3
/** The frame of reference of what is fixed by nature: positions are taken in the viewport. */
export const VIEWPORT_FRAME = "viewport"
/** The frames of reference a demo may name with `data-frame`. */
const FRAMES = ["document", VIEWPORT_FRAME]
/** The reduced form that is the motion itself, which the check does not hold to stillness. */
export const SAME_FORM = "same"
/** The reduced forms a demo may name with `data-reduced`. */
const REDUCED_FORMS = ["still", SAME_FORM]

/** How many distinct values the samples hold in the fields. */
function distinct(samples, fields) {
  return new Set(samples.map((sample) => JSON.stringify(fields.map((field) => sample[field])))).size
}

/** How many distinct values the samples hold in one field. */
function valuesIn(samples, field) {
  return new Set(samples.map((sample) => sample[field])).size
}

/** The fields that did not keep one value through the samples. */
function changed(samples, fields) {
  return fields.filter((field) => valuesIn(samples, field) > 1)
}

/** How many distinct states a list of samples holds. */
export function distinctStates(samples) {
  return distinct(samples, STATE)
}

/** How many distinct geometries a list of samples holds: a fade or a change of color makes no new one. */
export function distinctGeometries(samples) {
  return distinct(samples, GEOMETRY)
}

/**
 * A computed value with its numbers rounded, so that noise makes no new value while a motion still does: a length
 * in pixels, and the lengths of a `transform`'s matrix, to half a pixel; any other number to a hundredth.
 */
export function tidy(property, value) {
  const lengths = property === "transform" ? (MATRIX_LENGTHS[value.slice(0, value.indexOf("("))] ?? []) : []
  let at = -1
  return value.replace(/(?<![\w.])-?\d*\.?\d+(?:e[-+]?\d+)?(px)?/gi, (number, unit) => {
    at += 1
    const steps = unit !== undefined || lengths.includes(at) ? LENGTH_STEPS : NUMBER_STEPS
    return `${Math.round(Number.parseFloat(number) * steps) / steps}${unit ?? ""}`
  })
}

/**
 * The samples of one element with the two fields of the document in place of what the page read of a view
 * transition (`VIEW`). Each field joins, for the pseudo-elements of the transition sorted by name, the name with
 * the tidied values of its properties: `transform`, `width`, `height`, `clip-path`, `translate`, `scale` and
 * `rotate` for `view-transition-place`, `opacity` for `view-transition-fade`. A pseudo-element is told of only from
 * the sample in which those values first differ from the ones it began the transition with: a group that stays
 * where it is, as the root's does in a cross-fade, makes no change by coming and going. A field is empty when no
 * transition runs, and while nothing of it has left where it began.
 */
export function withViewFields(samples) {
  const began = new Map()
  const left = new Set()
  return samples.map(({ [VIEW]: pseudos = [], ...state }) => {
    const present = new Set()
    const sorted = [...pseudos].sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0))
    for (const [field, properties] of Object.entries(VIEW_FIELDS)) {
      const told = sorted.map(([pseudo, values]) => {
        const now = properties
          .map((property) => [property, tidy(property, values[property] ?? "none")])
          .filter(([, value]) => value !== "none")
          .map((pair) => pair.join(" "))
          .join(" ")
        const key = `${field} ${pseudo}`
        present.add(key)
        if (!began.has(key)) began.set(key, now)
        if (began.get(key) !== now) left.add(key)
        return left.has(key) ? `${pseudo} ${now}` : ""
      })
      state[field] = told.filter((part) => part !== "").join("; ")
    }
    for (const key of [...began.keys()].filter((known) => !present.has(known))) {
      began.delete(key)
      left.delete(key)
    }
    return state
  })
}

/** The fields a demo names with `data-moves`, in the order written; none when the attribute is absent or empty. */
export function parseMoves(text) {
  return (text ?? "").split(/\s+/).filter((field) => field !== "")
}

/** The fields that passed through three or more values in the samples: what moved, and not what changed at once. */
function moved(samples, fields) {
  return fields.filter((field) => valuesIn(samples, field) >= MOTION_STATES)
}

/**
 * Whether the trigger set a motion off: the samples of one watched element, at least, hold three or more states.
 * With `moves`, the fields a demo names, every one of them must have moved in one watched element: a demo then
 * shows the motion of its entry, and not any motion. `watched` is one list of samples for each watched element,
 * and `note` names what moved.
 */
export function movesVerdict(watched, moves = []) {
  const most = Math.max(0, ...watched.map(distinctStates))
  if (most < MOTION_STATES)
    return { passed: false, detail: most <= 1 ? "nothing changed" : "the change came at once, with no state between" }
  const perElement = watched.map((samples) => moved(samples, STATE))
  const note = [...new Set(perElement.flat())].join(", ")
  if (moves.length === 0 || perElement.some((fields) => moves.every((field) => fields.includes(field))))
    return { passed: true, detail: "", note }
  const still = moves.filter((field) => !perElement.some((fields) => fields.includes(field)))
  const missing = still.length > 0 ? still : moves
  return {
    passed: false,
    detail: `${missing.join(", ")} did not move in one element; what moved: ${note || "nothing"}`,
  }
}

/** Whether nothing travelled: no watched element shows three or more geometries. A change of place at once is allowed. */
export function reducedVerdict(watched) {
  const travelled = watched
    .map((samples, index) => ({ index, places: distinctGeometries(samples), fields: changed(samples, GEOMETRY) }))
    .filter(({ places }) => places >= MOTION_STATES)
    .map(({ index, places, fields }) => `watched element ${index + 1} took ${places} geometries (${fields.join(", ")})`)
  return { passed: travelled.length === 0, detail: travelled.join("; ") }
}

/**
 * Whether the content shows: every element that is read is visible, has an area and is not clipped away.
 * `elements` holds, for each, `visible` (what `checkVisibility` said), `hasArea` and its computed `clipPath`.
 */
export function readVerdict(elements) {
  if (elements.length === 0) return { passed: false, detail: "it holds no element to read" }
  const hidden = elements
    .map(({ visible, hasArea, clipPath }, index) => {
      const element = `element ${index + 1} of ${elements.length}`
      if (!visible) return `${element} is hidden by display, visibility or opacity`
      if (!hasArea) return `${element} has no area`
      return clipHidesAll(clipPath) ? `${element} is clipped away by ${clipPath}` : undefined
    })
    .filter((reason) => reason !== undefined)
  return { passed: hidden.length === 0, detail: hidden.join("; ") }
}

/** The distance of a drag written as `dx,dy` in CSS pixels, or nothing when it is not two numbers or moves nowhere. */
export function parseDrag(text) {
  const parts = (text ?? "").split(",").map((part) => part.trim())
  if (parts.length !== 2 || parts.some((part) => !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(part))) return undefined
  const [dx, dy] = parts.map(Number)
  return dx === 0 && dy === 0 ? undefined : { dx, dy }
}

/** The share of the box a length of an inset takes; only a percentage is known without the box. */
function share(length) {
  return length.endsWith("%") ? Number.parseFloat(length) : 0
}

/**
 * Whether a computed `clip-path` leaves nothing of its element: an inset whose two sides of one axis meet, or a
 * circle or an ellipse with no radius. Any other shape is taken to show something.
 */
export function clipHidesAll(clipPath) {
  const shape = /^(inset|circle|ellipse)\((.*)\)(?:\s+[a-z-]+)?$/.exec((clipPath ?? "").trim())
  if (!shape) return false
  const [, kind, inside] = shape
  const values = inside
    .split(/\s+(?:round|at)\s+|^at\s+/)[0]
    .trim()
    .split(/\s+/)
    .filter((value) => value !== "")
  const isZero = (value) => Number.parseFloat(value) === 0
  if (kind === "circle") return values.length === 1 && isZero(values[0])
  if (kind === "ellipse") return values.length === 2 && values.some(isZero)
  if (values.length === 0 || values.length > 4) return false
  const [top, right = top, bottom = top, left = right] = values.map(share)
  return top + bottom >= 100 || left + right >= 100
}

/**
 * What a section breaks of the protocol of a demo page, or nothing. `section` holds its attributes as written
 * (`null` when absent) and how many elements in it are marked `data-watch` (`watched`) and `data-control` (`controls`).
 */
export function faultOf({ name, trigger, drag, frame, reduced, moves, watched, controls }) {
  const unknown = parseMoves(moves).filter((field) => !STATE.includes(field))
  if (unknown.length > 0) return `its data-moves names ${unknown.join(", ")}, which is none of ${STATE.join(", ")}`
  if (name.trim() === "") return "its data-entry is empty"
  if (trigger === null) return "it names no data-trigger"
  if (!TRIGGERS.includes(trigger)) return `its data-trigger "${trigger}" is none of ${TRIGGERS.join(", ")}`
  if (watched === 0) return "no element in it is marked data-watch"
  if (controls > 1) return `${controls} elements in it are marked data-control`
  if (trigger === "drag" && drag === null) return "a drag names no data-drag"
  if (trigger === "drag" && parseDrag(drag) === undefined) return `its data-drag "${drag}" is not a distance "dx,dy"`
  if (frame !== null && !FRAMES.includes(frame)) return `its data-frame "${frame}" is none of ${FRAMES.join(", ")}`
  if (reduced !== null && !REDUCED_FORMS.includes(reduced))
    return `its data-reduced "${reduced}" is none of ${REDUCED_FORMS.join(", ")}`
  return undefined
}
