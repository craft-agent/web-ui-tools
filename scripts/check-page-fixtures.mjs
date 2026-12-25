/** The pages `check-page.mjs` checks, and the server that gives them. */
import http from "node:http"
import { ONE_PIXEL, OUTSIDE } from "./check-shared.mjs"

/** A marker for the console line the call asks to ignore. */
export const IGNORED = "ignored by the call"
/** The console line a page that leaves prints first. */
export const SAID_BEFORE_LEAVING = "said before leaving"
/** Where the pages that leave go: an address of the host no rule of these checks holds. */
const LEAVE_TO = `https://${OUTSIDE}/landed`
/** What a page that leaves shows before it goes: an image with no text alternative, a missing image and an error. */
const BEFORE_LEAVING = `<img id="leaving-bare" src="/ok.png"><img src="/missing.png" alt="missing">
<script>console.error(${JSON.stringify(SAID_BEFORE_LEAVING)})</script>`
/** Where the pages that go on to another page of this server end. */
export const MOVED_TO = "/moved-to"
/** Where the pages that go on while they are read end: a page with an error and a missing image of its own, which must be in no report of the page asked for. */
export const WENT_TO = "/went-to"
/** The console line a page that goes on while it is read prints first. */
export const SAID_BEFORE_GOING = "said before going on"
/** What a page that goes on while it is read shows before it goes: an image with no text alternative, a missing image and an error. */
const BEFORE_GOING = `<img id="going-bare" src="/ok.png"><img src="/missing.png" alt="missing">
<script>console.error(${JSON.stringify(SAID_BEFORE_GOING)})</script>`
/** What makes a page taller than any viewport of the checks, so the warm-up scrolls it. */
const TALLER_THAN_VIEWPORT = '<div style="height:300vh"></div>'
/** What makes a page so tall that the warm-up then scrolls it for more than a second. */
const MUCH_TALLER_THAN_VIEWPORT = '<div style="height:1000vh"></div>'
/** An address of this server that is never answered, so a navigation to it is under way until the page takes it back. */
const NEVER_ANSWERED = "/never-answered"
/** An address of this server whose connection is closed with no answer, so a navigation to it does not load. */
export const NO_ANSWER = "/no-answer"
/** An address this server answers with a file to save, so a navigation to it ends with no other document. */
const DOWNLOAD = "/download.bin"
/** An address this server answers with a file to save only after a while, so a navigation to it is under way until then and ends with no other document. */
const LATE_DOWNLOAD = "/late-download.bin"
/** How long that answer takes: longer than the warm-up of a page of `TALLER_THAN_VIEWPORT` and than a screenshot of it, so the navigation is still under way as the loader looks. */
const LATE_DOWNLOAD_MS = 2_000
/** An address this server answers with a file to save only once the loader has stopped waiting for a page to be quiet, so a navigation to it that starts as the page has loaded is under way when the page is ready. */
const DOWNLOAD_PAST_QUIET = "/download-past-quiet.bin"
/** How long that answer takes: longer than the loader waits for a page's network to be quiet, which is the 5 seconds of `QUIET_MS` in `src/driver/ready.ts`. */
const DOWNLOAD_PAST_QUIET_MS = 6_500
/** The page whose body is said to be gzip and is not, so its document fails after its answer. */
export const UNDECODED = "/undecoded"
/** The address that redirects to the one whose connection is closed with no answer. */
export const REDIRECTS_NOWHERE = "/redirects-nowhere"
/** An address this server does not know, which it answers 404 with a page of its own, as it does every such address. */
export const NOT_HERE = "/not-here"
/** The page that is answered 404 and goes on to another page of this server before it has loaded. */
export const MISSING_MOVED = "/missing-moved"
/** Where the page that goes on a second after it has loaded ends. */
export const ARRIVES_SLOWLY = "/arrives-slowly"
/** How long the slow image takes, so the selector of its page shows before the page has loaded. */
const SLOW_IMAGE_MS = 500
/** The address the page that changes its own with the history API shows. */
export const SHOWN_ADDRESS = "/moved-history/shown?tab=2"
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
/** A shadow tree whose text turns from faint to readable over 2 seconds from load. */
const SHADOW_FADE_SCRIPT = `const root = document.querySelector("#fade-host").attachShadow({ mode: "open" })
root.innerHTML = '<style>p{color:#ddd;transition:color 2s linear}</style><p>Readable soon</p>'
const text = root.querySelector("p")
getComputedStyle(text).color
text.style.color = "#222"`
/** A wrapper below the fold that fades in over 1.2 seconds from the first scroll. */
const SCROLL_FADE_SCRIPT = `addEventListener("scroll", () => document.querySelector("#fader").classList.add("go"), { once: true })`
/** A parent whose opacity transition runs for a minute from load. */
const LONG_FADE_SCRIPT = `const fader = document.querySelector("#long-fader")
getComputedStyle(fader).opacity
fader.classList.add("go")`
/** The styles of the fade pages. */
const FADE_CSS = `#fader{margin-top:110vh;opacity:.12}
#fader.go{opacity:1;transition:opacity 1.2s linear}
#long-fader{opacity:.15}
#long-fader.go{opacity:1;transition:opacity 60s linear}`
/** A shadow tree with a button whose outline is off and that shows nothing for focus. */
const FOCUS_SHADOW_SCRIPT = `document.querySelector("#focus-shadow").attachShadow({ mode: "open" }).innerHTML = '<button id="deep" style="outline:none">Deep</button>'`
/** The stylesheet the focus pages use, which a page under a strict policy can load. */
const FOCUS_LINK = '<link rel="stylesheet" href="/focus.css">'
/**
 * How many stops a focus walk visits at most: a copy of `MAX_STOPS` in `src/core/page/checks/focus.script.ts`, which a
 * plain script cannot import. If the two differ, `/focus-limit` stops being exactly at the limit and the lines that
 * name `stop_limit` fail.
 */
export const MAX_STOPS = 60
/** How many links the page with more stops than a walk visits has. */
export const MANY_STOPS = MAX_STOPS + 10
/** How tall the tall page is in pixels, which is past the height a screenshot is cut at. */
export const TALL_HEIGHT = 20_000
/** The styles of a page that is white in the light scheme and black in the dark one. */
const SCHEME_CSS =
  "body{background:#fff;color:#000}@media (prefers-color-scheme:dark){body{background:#000;color:#fff}}"
/** The links of a page whose stops are all with the browser's ring: `count` of them. */
const links = (count) => Array.from({ length: count }, (_, index) => `<a href="#">Link ${index + 1}</a>`).join("\n")
/** The styles of the focus pages: each case turns the outline off and, in some, shows focus another way. */
const FOCUS_CSS = `.bare{outline:none}
.wrap:focus-within{outline:2px solid #06c}
.mark{position:relative}
.mark:focus-visible::after{content:"";position:absolute;inset:0;border:3px solid #06c}
.slow{background-color:#fff;transition:background-color 2s}
.slow:focus{background-color:#0a0}
.hidden{position:absolute;width:1px;height:1px;opacity:0}
input:focus-visible + label{outline:2px solid #06c}
.slide{position:absolute;left:-9999px}
.slide:focus{left:10px}`
/** Two fields that take text, whose content the page reports if Tab ever changes it. */
const FOCUS_TEXT_SCRIPT = `const notes = document.querySelector("#notes")
const editor = document.querySelector("#editor")
const changed = (name) => console.error(name + " changed")
notes.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return
  event.preventDefault()
  notes.setRangeText("\\t", notes.selectionStart, notes.selectionEnd, "end")
  changed("notes")
})
editor.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return
  event.preventDefault()
  document.execCommand("insertText", false, "\\t")
})
new MutationObserver(() => changed("editor")).observe(editor, { subtree: true, childList: true, characterData: true })`
/** The stops of the focus page, in order, each a case of the check: only the ones named `plain`, `div-stop`, `after-frame` and `deep` show nothing. */
const FOCUS_STOPS = `<a id="ring" href="#">Ring</a>
<a id="plain" class="bare" href="#">Plain</a>
<div class="wrap"><button id="wrapped" class="bare">Wrapped</button></div>
<div><input id="text-field" class="bare" aria-label="Field" value="text"></div>
<div><button id="marked" class="bare mark">Marked</button></div>
<div><a id="slow" class="bare slow" href="#">Slow</a></div>
<div><input id="hidden-box" class="bare hidden" type="checkbox"><label for="hidden-box">Hidden box</label></div>
<div><a id="slide" class="bare slide" href="#">Slide</a></div>
<div id="div-stop" class="bare" tabindex="0">Div</div>
<iframe title="Two links" src="/focus-frame"></iframe>
<a id="after-frame" class="bare" href="#">After the frame</a>
<div id="focus-shadow"></div><script>${FOCUS_SHADOW_SCRIPT}</script>`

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
    "/a11y-fade": html(`<style>${FADE_CSS}</style><div id="fade-host"></div>
<div id="fader"><p style="color:#222">Legible</p><p id="real" style="color:#aaa">Too faint</p></div>
<script>${SHADOW_FADE_SCRIPT}
${SCROLL_FADE_SCRIPT}</script>`),
    "/a11y-long-fade": html(`<style>${FADE_CSS}</style>
<div id="long-fader"><p style="color:#222">Dark</p></div><p id="real" style="color:#aaa">Too faint</p>
<script>${LONG_FADE_SCRIPT}</script>`),
    "/shadow-faults": html(`<div id="shadow-host"></div><script>${SHADOW_BUTTON_SCRIPT}</script>`),
    "/own-axe": html(`<button></button><script>${OWN_AXE_SCRIPT}</script>`),
    "/module-loader": html(`<script>${MODULE_LOADER_SCRIPT}</script><button></button>`),
    "/video": html(`<video autoplay src="http://${OUTSIDE}/never.mp4"></video>`),
    "/focus": html(`${FOCUS_LINK}${FOCUS_STOPS}`),
    "/focus-frame": html('<a href="#">One</a> <a href="#">Two</a>'),
    "/focus-text": html(
      `${FOCUS_LINK}<textarea id="notes" aria-label="Notes">text</textarea>
<div id="editor" role="textbox" aria-label="Editor" contenteditable="true">edit</div>
<a id="after-text" href="#">After the fields</a><script>${FOCUS_TEXT_SCRIPT}</script>`,
    ),
    "/focus-limit": html(links(MAX_STOPS)),
    "/focus-many": html(links(MANY_STOPS)),
    "/policy-focus": html(
      `${FOCUS_LINK}<a id="policy-ring" href="#">Ring</a><a id="policy-bare" class="bare" href="#">Bare</a>`,
    ),
    "/scheme": html(`<style>${SCHEME_CSS}</style><p>Follows the color scheme</p>`),
    "/tall": html(`<div style="height:${TALL_HEIGHT}px;background:linear-gradient(#fff,#06c)">tall</div>`),
    "/leave-meta": html(`<meta http-equiv="refresh" content="0; URL=${LEAVE_TO}">${BEFORE_LEAVING}`),
    "/leave-script": html(
      `${BEFORE_LEAVING}<script>addEventListener("load", () => { location.href = "${LEAVE_TO}" })</script>`,
    ),
    "/leave-back": html(
      `${BEFORE_LEAVING}<script>addEventListener("load", () => { location.href = "${LEAVE_TO}"; window.stop() })</script>`,
    ),
    "/went-scroll": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("scroll", () => { location.href = "${WENT_TO}" }, { once: true })</script>`,
    ),
    "/went-focus": html(
      `${BEFORE_GOING}<a id="going-stop" href="#">A stop</a><script>addEventListener("focusin", () => { location.href = "${WENT_TO}" }, { once: true })</script>`,
    ),
    "/went-again": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("scroll", () => {
  if (!sessionStorage.getItem("again")) { sessionStorage.setItem("again", "1"); location.reload() }
}, { once: true })</script>`,
    ),
    // They go while they are read to the address whose connection is closed with no answer: at the first scroll, which
    // the warm-up makes, and at the first focus, which the focus check's step makes.
    "/went-nowhere-scroll": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("scroll", () => { location.href = "${NO_ANSWER}" }, { once: true })</script>`,
    ),
    "/went-nowhere-focus": html(
      `${BEFORE_GOING}<a id="going-stop" href="#">A stop</a><script>addEventListener("focusin", () => { location.href = "${NO_ANSWER}" }, { once: true })</script>`,
    ),
    // The address is never answered, and the page stops 20 ms after its first scroll, while the warm-up goes on
    // scrolling it for more than a second: the navigation is under way when it is taken back, and it is taken back long
    // before the loader looks.
    "/went-back": html(
      `${BEFORE_GOING}${MUCH_TALLER_THAN_VIEWPORT}<script>addEventListener("scroll", () => {
  location.href = "${NEVER_ANSWERED}"
  setTimeout(() => window.stop(), 20)
}, { once: true })</script>`,
    ),
    // The download starts at the page's first focus, while the focus check's step runs, and the page stays where it is.
    "/went-download": html(
      `${BEFORE_GOING}<a id="going-stop" href="#">A stop</a><script>addEventListener("focusin", () => { location.href = "${DOWNLOAD}" }, { once: true })</script>`,
    ),
    // The download starts at the page's first scroll, which the warm-up makes, and is answered only after the warm-up
    // has ended: it is under way as the first check is to start, and the page stays where it is.
    "/went-late-download": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("scroll", () => { location.href = "${LATE_DOWNLOAD}" }, { once: true })</script>`,
    ),
    // The download starts as the page has loaded and is answered only once the loader's wait for quiet has run out:
    // it is under way when the page is ready, before its warm-up.
    "/went-ready-download": html(
      `${BEFORE_GOING}<script>addEventListener("load", () => { location.href = "${DOWNLOAD_PAST_QUIET}" })</script>`,
    ),
    // A screenshot of a page taller than the viewport resizes it, so the page goes on while its screenshot is taken.
    "/went-resize": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("resize", () => { location.href = "${WENT_TO}" }, { once: true })</script>`,
    ),
    // The same download starts at the resize a screenshot of the page causes, and is answered only after the
    // screenshot has been taken: it is under way when the last step has ended.
    "/went-resize-download": html(
      `${BEFORE_GOING}${TALLER_THAN_VIEWPORT}<script>addEventListener("resize", () => { location.href = "${LATE_DOWNLOAD}" }, { once: true })</script>`,
    ),
    // The timer only has to end after the loader's first wait began; if it ends earlier the report is the same, since
    // the navigation is followed either way.
    "/went-later": html(
      `${BEFORE_GOING}<script>addEventListener("load", () => setTimeout(() => { location.href = "${ARRIVES_SLOWLY}" }, 1000))</script>`,
    ),
    [ARRIVES_SLOWLY]: html(
      '<p id="arrived-slowly">Arrived</p><button id="slow-bare-button"></button><img src="/slow.png" alt="slow">',
    ),
    [WENT_TO]: html(
      '<p id="went-here">Went here</p><button id="went-bare-button"></button><img src="/also-missing.png" alt="also missing"><script>console.error("said after going on")</script>',
    ),
    [MOVED_TO]: html('<p id="arrived">Arrived</p><button id="bare-button"></button>'),
    "/moved-meta": html(`<meta http-equiv="refresh" content="0; URL=${MOVED_TO}"><img id="moved-bare" src="/ok.png">`),
    "/moved-script": html(
      `<img id="moved-bare" src="/ok.png"><script>addEventListener("load", () => { location.href = "${MOVED_TO}" })</script>`,
    ),
    "/moved-history": html(
      `<img id="moved-bare" src="/ok.png"><script>history.replaceState(null, "", "${SHOWN_ADDRESS}")</script>`,
    ),
    // They go once loaded, so what they show until then is there to be reported.
    "/moved-nowhere": html(
      `${BEFORE_GOING}<script>addEventListener("load", () => { location.href = "${NO_ANSWER}" })</script>`,
    ),
    "/moved-missing": html(
      `${BEFORE_GOING}<script>addEventListener("load", () => { location.href = "${NOT_HERE}" })</script>`,
    ),
    "/spelled%7Cso": html("<p>Spelled</p>"),
  }
  /** Answers with a file to save. */
  const sendDownload = (response) => {
    response.setHeader("content-type", "application/octet-stream")
    response.setHeader("content-disposition", 'attachment; filename="download.bin"')
    response.end("bytes")
  }
  return http.createServer((request, response) => {
    const path = request.url
    if (path === "/redirect") {
      response.statusCode = 302
      response.setHeader("location", `http://${OUTSIDE}/landed`)
      response.end()
    } else if (path === "/moved-redirect") {
      response.statusCode = 302
      response.setHeader("location", MOVED_TO)
      response.end()
    } else if (path === MISSING_MOVED) {
      // The script runs before the page has loaded.
      response.statusCode = 404
      response.setHeader("content-type", "text/html")
      response.end(html(`<script>location.href = "${MOVED_TO}"</script><p>Missing</p>`))
    } else if (path === UNDECODED) {
      // The browser cannot decode a body that is not the gzip it is said to be.
      response.setHeader("content-type", "text/html")
      response.setHeader("content-encoding", "gzip")
      response.end(html("<p>Not gzip</p>"))
    } else if (path === REDIRECTS_NOWHERE) {
      response.statusCode = 302
      response.setHeader("location", NO_ANSWER)
      response.end()
    } else if (Object.hasOwn(pages, path)) {
      response.setHeader("content-type", "text/html")
      if (path.startsWith("/policy")) response.setHeader("content-security-policy", CSP)
      response.end(pages[path])
    } else if (path === "/fixture.css") {
      response.setHeader("content-type", "text/css")
      response.end("body{margin:0}#policy-wide{width:1800px}")
    } else if (path === "/focus.css") {
      response.setHeader("content-type", "text/css")
      response.end(FOCUS_CSS)
    } else if (path === "/ok.png" || path === "/lazy.png") {
      if (path === "/lazy.png") lazyRequests.push(path)
      response.setHeader("content-type", "image/png")
      response.end(ONE_PIXEL)
    } else if (path === NEVER_ANSWERED) {
      // Left unanswered: the page takes its navigation back, and the connection ends with it.
    } else if (path === NO_ANSWER) {
      // Closed unanswered: the navigation to it fails.
      request.socket.destroy()
    } else if (path === DOWNLOAD) {
      sendDownload(response)
    } else if (path === LATE_DOWNLOAD) {
      setTimeout(() => sendDownload(response), LATE_DOWNLOAD_MS)
    } else if (path === DOWNLOAD_PAST_QUIET) {
      setTimeout(() => sendDownload(response), DOWNLOAD_PAST_QUIET_MS)
    } else if (path === "/slow.png") {
      setTimeout(() => {
        response.setHeader("content-type", "image/png")
        response.end(ONE_PIXEL)
      }, SLOW_IMAGE_MS)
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
