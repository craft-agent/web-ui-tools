/** The parts of `check-motion.mjs` that need no browser: what a list of samples holds, and the verdicts on it. */

/** The ways a demo may be set off. */
export const TRIGGERS = ["enter", "progress", "hover", "focus", "press", "drag", "load", "time"]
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
  "letter-spacing",
]
/** The field of a sample that holds the words of an element: what a counter, a typed line or a swapped word changes. */
export const TEXT = "text"
/** The fields of a sample's rectangle. */
const RECTANGLE = ["x", "y", "width", "height"]
/** Every field of a sample: the state of an element. */
const STATE = [...RECTANGLE, ...PROPERTIES, TEXT]
/** The fields that say where an element is and what shape it has: its geometry. A path that morphs changes shape. */
const GEOMETRY = [...RECTANGLE, "transform", "translate", "scale", "rotate", "clip-path", "d", "offset-distance"]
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
