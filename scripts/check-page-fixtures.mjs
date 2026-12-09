/** The pages `check-page.mjs` checks, and the server that gives them. */
import http from "node:http"
import { ONE_PIXEL, OUTSIDE } from "./check-shared.mjs"

/** A marker for the console line the call asks to ignore. */
export const IGNORED = "ignored by the call"
/** A data URL longer than the budget that cannot decode as an image. */
export const BROKEN_DATA = `data:image/png;base64,${"A".repeat(100)}`

/** A policy that also disallows assigning strings to script sinks. */
const CSP = "default-src 'self'; script-src 'self'; require-trusted-types-for 'script'"
/** The root element of a page the rules find fault with: a language and another that disagrees with it. */
const MISMATCHED_LANGUAGES = 'lang="en" xml:lang="fr"'
/**
 * A page's own `axe`, which it watches, with the names of its own window's properties, on a timer and at the end of
 * every task it can see, until the page has been up for long enough.
 */
const OWN_AXE_SCRIPT = `const mine = { own: true }
window.axe = mine
const names = new Set(Object.getOwnPropertyNames(window))
const watch = (where) => {
  if (window.axe !== mine) console.error("axe was replaced, seen in " + where)
  const added = Object.getOwnPropertyNames(window).filter((name) => !names.has(name))
  if (added.length > 0) console.error("window gained " + added.join(", ") + ", seen in " + where)
}
setInterval(() => watch("a timer"), 1)
const tasks = new MessageChannel()
tasks.port1.onmessage = () => { watch("the end of a task"); if (performance.now() < 20000) tasks.port2.postMessage(0) }
tasks.port2.postMessage(0)`
/** A module loader a page has, which reports each use of it. */
const MODULE_LOADER_SCRIPT = `window.define = Object.assign(() => console.error("define was called"), { amd: {} })
window.module = {
  get exports() { console.error("module.exports was read") },
  set exports(value) { console.error("module.exports was set") },
}`
/** A shadow tree with a button that has no name. */
const SHADOW_BUTTON_SCRIPT = `document.querySelector("#shadow-host").attachShadow({ mode: "open" }).innerHTML = "<button></button>"`

/** A page the rules find nothing in: it has a language, a title and a heading, which `bypass` asks of every page. */
function html(body, { viewport = true, root = 'lang="en"' } = {}) {
  return `<!doctype html><html ${root}><meta charset="utf-8"><title>checked page</title>
${viewport ? '<meta name="viewport" content="width=device-width, initial-scale=1">' : ""}
<link rel="stylesheet" href="/fixture.css">${body}<h1>checked page</h1>`
}

/** The server of the pages; `lazyRequests` collects each request of the lazy image. */
export function serve(lazyRequests) {
  const clippedAndFixed = `<div style="width:200px;overflow-x:hidden"><div id="clipped" style="width:2000px">clipped</div></div>
<div id="fixed" style="position:fixed;width:2000px">fixed</div>`
  const pages = {
    "/clean": html('<p>Clean</p><img src="/ok.png" alt="ok">'),
    "/faults": html(`<div id="wide" style="width:1800px">wide</div>
<img id="missing" src="/missing.png" alt="missing"><img id="outside" src="http://${OUTSIDE}/image.png" alt="outside">
<script>console.error("page says error"); console.error(${JSON.stringify(IGNORED)}); throw new Error("page threw")</script>`),
    "/clipped": html(clippedAndFixed),
    "/outermost": html(
      `${clippedAndFixed}<div id="outer" style="width:1800px"><div id="inner" style="width:2000px">wide</div></div>`,
    ),
    "/rtl": html(`<body dir="rtl"><div id="rtl-wide" style="width:1800px">wide</div>
<div id="rtl-right" style="position:absolute;top:0;left:1500px;width:300px;height:10px"></div>`),
    "/no-meta": html('<div style="width:600px">wide</div>', { viewport: false }),
    "/images": html(`<img id="unsized" src="/unsized.svg" alt="SVG"><img id="zero" src="/zero.svg" alt="Zero-sized SVG">
<div id="host"></div><script src="/shadow.js"></script><img id="data" src="${BROKEN_DATA}" alt="data">
<div style="height:40000px"></div><img id="lazy" loading="lazy" src="/lazy.png" alt="lazy">`),
    "/frames": html('<iframe src="/clean"></iframe><iframe src="/clean" style="display:none"></iframe>'),
    "/policy": html('<div id="policy-wide">wide</div><img id="policy-img" src="/missing.png" alt="policy">'),
    "/policy-faults": html('<img id="policy-bare" src="/ok.png">'),
    "/a11y-faults": html(
      `<img id="bare-image" src="/ok.png"><button id="first-button"></button><button></button>
<p id="faint" style="color:#aaa">Low contrast</p>`,
      { root: MISMATCHED_LANGUAGES },
    ),
    "/undecided": html(`<p id="over-image" style="background-image:url(/ok.png);color:#777">Text over an image</p>`),
    "/shadow-faults": html(`<div id="shadow-host"></div><script>${SHADOW_BUTTON_SCRIPT}</script>`),
    "/own-axe": html(`<button></button><script>${OWN_AXE_SCRIPT}</script>`),
    "/module-loader": html(`<script>${MODULE_LOADER_SCRIPT}</script><button></button>`),
    "/video": html(`<video autoplay src="http://${OUTSIDE}/never.mp4"></video>`),
  }
  return http.createServer((request, response) => {
    const path = request.url
    if (Object.hasOwn(pages, path)) {
      response.setHeader("content-type", "text/html")
      if (path.startsWith("/policy")) response.setHeader("content-security-policy", CSP)
      response.end(pages[path])
    } else if (path === "/fixture.css") {
      response.setHeader("content-type", "text/css")
      response.end("body{margin:0}#policy-wide{width:1800px}")
    } else if (path === "/ok.png" || path === "/lazy.png") {
      if (path === "/lazy.png") lazyRequests.push(path)
      response.setHeader("content-type", "image/png")
      response.end(ONE_PIXEL)
    } else if (path === "/unsized.svg" || path === "/zero.svg") {
      response.setHeader("content-type", "image/svg+xml")
      const size = path === "/zero.svg" ? ' width="0" height="0"' : ""
      response.end(`<svg xmlns="http://www.w3.org/2000/svg"${size}><circle cx="15" cy="15" r="10"/></svg>`)
    } else if (path === "/shadow.js") {
      response.setHeader("content-type", "text/javascript")
      response.end(`const shadow = document.querySelector("#host").attachShadow({ mode: "open" })
const image = new Image()
image.id = "shadow-image"
image.src = "/missing.png"
shadow.append(image)`)
    } else if (path === "/favicon.ico") {
      response.statusCode = 204
      response.end()
    } else {
      response.statusCode = 404
      response.end(html("<p>Not here</p>"))
    }
  })
}
