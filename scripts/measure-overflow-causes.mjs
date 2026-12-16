/** The kinds of cause that are added to a page, in the order the report gives them. */
export const CAUSE_NAMES = [
  "block",
  "word",
  "nowrap",
  "image",
  "table",
  "pre",
  "margin",
  "absolute",
  "translate",
  "row",
]
/** The places a cause is added: `top`, first in the body, and `deep`, last in the deepest container that is rendered. */
export const PLACES = ["top", "deep"]
/** The tags of the containers a cause may be added to, as a selector. `addIn` holds the same text, which it must. */
export const CONTAINER_TAGS =
  "div, section, article, main, aside, header, footer, nav, li, td, th, dd, form, fieldset, figure, blockquote"
/** The colour the boxes of a cause are filled with. */
const FILL = "#c0392b"
/** The letters of the alphabet, which the long texts are made of. */
const ALPHABET = "abcdefghijklmnopqrstuvwxyz"
/** One sentence of 44 characters, which the unbroken line is made of. */
const SENTENCE = "The quick brown fox jumps over the lazy dog."
/** How many cells the table's row has. */
const CELLS = 8
/** How wide each cell of the table is at least, in pixels. */
const CELL_MIN = 110
/** How many boxes the flex row has. */
const BOXES = 5
/** How wide each box of the flex row is, in pixels. */
const BOX_BASIS = 180
/** How tall the boxes of the causes are, in pixels. */
const BOX_HEIGHT = 40
/** The size of the image, in pixels. */
const IMAGE = { width: 800, height: 60 }

/** The `data:` address of an image of the given size, which asks for nothing from the network. */
const imageSource = ({ width, height }) =>
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'%3E%3Crect width='${width}' height='${height}' fill='%23${FILL.slice(1)}'/%3E%3C/svg%3E`

/** A box with a background, whose own styles are `style`. */
const box = (style) => `<div style="${style};background:${FILL}"></div>`

/** The markup of each kind of cause: one root element, with its styles inline and no id, class or data attribute. */
const MARKUP = {
  block: () => box(`width:800px;height:${BOX_HEIGHT}px`),
  word: () => `<p>${ALPHABET.repeat(5)}</p>`,
  nowrap: () => `<p style="white-space:nowrap">${[SENTENCE, SENTENCE, SENTENCE, SENTENCE].join(" ")}</p>`,
  image: () => `<img src="${imageSource(IMAGE)}" width="${IMAGE.width}" height="${IMAGE.height}" alt="">`,
  table: () =>
    `<table><tr>${Array.from({ length: CELLS }, () => `<td style="min-width:${CELL_MIN}px">cell</td>`).join("")}</tr></table>`,
  pre: () => `<pre>${"0123456789".repeat(14)}</pre>`,
  margin: () => box(`height:${BOX_HEIGHT}px;margin-right:-500px`),
  absolute: () => box(`position:absolute;left:100%;width:400px;height:${BOX_HEIGHT}px`),
  translate: () => box(`width:300px;height:${BOX_HEIGHT}px;transform:translateX(600px)`),
  row: () =>
    `<div style="display:flex;flex-wrap:nowrap">${Array.from({ length: BOXES }, () => box(`flex:0 0 ${BOX_BASIS}px;height:${BOX_HEIGHT}px`)).join("")}</div>`,
}

/** The markup of the cause named, or nothing when it is no cause. */
export function causeHtml(name) {
  return Object.hasOwn(MARKUP, name) ? MARKUP[name]() : undefined
}

/**
 * Puts a cause into the page being parsed, at the end of its markup, and sets `window.measureAdded` to `{ cause, at,
 * placed, element }`: `placed` false and `element` null when the place does not exist. `html` is the cause's markup;
 * it is put first in the body for `top`, and last in the deepest container that is rendered for `deep`: of the
 * body's descendants with one of the container tags that have a box, the one with the most ancestors, the first in
 * document order on a tie. Removes its own script. It stands alone, since the browser is given its text, and holds no
 * less-than sign, so that its text is safe in a script element.
 */
export const addIn = ({ cause, at, html }) => {
  const TAGS =
    "div, section, article, main, aside, header, footer, nav, li, td, th, dd, form, fieldset, figure, blockquote"
  const template = document.createElement("template")
  template.innerHTML = html
  const element = template.content.firstElementChild
  let parent = null
  if (at === "top") parent = document.body
  else {
    let most = -1
    for (const one of document.body.querySelectorAll(TAGS)) {
      if (one.getClientRects().length === 0 || one.offsetWidth === 0 || one.offsetHeight === 0) continue
      let ancestors = 0
      for (let node = one.parentNode; node !== null; node = node.parentNode) ancestors += 1
      if (ancestors > most) {
        most = ancestors
        parent = one
      }
    }
  }
  const placed = parent !== null && element !== null
  if (placed && at === "top") parent.insertBefore(element, parent.firstChild)
  else if (placed) parent.appendChild(element)
  window.measureAdded = { cause, at, placed, element: placed ? element : null }
  document.currentScript?.remove()
}

/** The script element that adds a cause: the text of `addIn` called with the arguments, `<` escaped in them. */
export function scriptOf(spec) {
  const json = JSON.stringify(spec).replace(/</g, "\\u003c")
  return `<script>(${addIn.toString()})(${json})</script>`
}

/** The query that asks for a cause at a place. */
export function queryOf({ cause, at }) {
  return `?cause=${encodeURIComponent(cause)}&at=${encodeURIComponent(at)}`
}

/**
 * The `change` of a files handler that adds causes: an HTML page whose query holds `cause` and `at` gets the script
 * of that cause at the end of its bytes; any other file is sent as it is. An unknown cause or place, or one of the
 * two missing, gives nothing, which the server answers as not found.
 */
export function changeCause(url, type, body) {
  const asked = url.searchParams
  if (!type.startsWith("text/html") || (!asked.has("cause") && !asked.has("at"))) return body
  const cause = asked.get("cause")
  const at = asked.get("at")
  const html = causeHtml(cause)
  if (html === undefined || !PLACES.includes(at)) return undefined
  return Buffer.concat([body, Buffer.from(scriptOf({ cause, at, html }))])
}
