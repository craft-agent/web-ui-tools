import { readFileSync, realpathSync, statSync } from "node:fs"
import http from "node:http"
import { extname, join, resolve, sep } from "node:path"

/** The content types of the files a corpus's pages may ask their server for, by extension. */
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".xhtml": "application/xhtml+xml",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".jfif": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".vtt": "text/vtt",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
}
/** The type of a file whose extension is not in the table. */
const UNKNOWN_TYPE = "application/octet-stream"
/** The file a path that names a directory serves. */
const INDEX = "index.html"
/** The methods that are answered. */
const METHODS = ["GET", "HEAD"]
/** The origin a request's path is read against, to make a `URL` of it. */
const ORIGIN = "http://localhost"
/** The status codes and the text of an answer that has no file. */
const NOT_FOUND = 404
const NOT_ALLOWED = 405
const NOT_HERE = "not here"
/** The status codes of an answer to a range request. */
const PARTIAL = 206
const RANGE_NOT_SATISFIABLE = 416
/** A `Range` header of one range of bytes: the start and the end, either of which may be left out. */
const RANGE = /^bytes=(\d*)-(\d*)$/
/** What `rangeOf` gives for a range that holds no byte of the file. */
const UNSATISFIABLE = Symbol("unsatisfiable")

/** Whether the path is a file. */
const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true

/** Whether the path is a directory. */
const isDirectory = (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true

/**
 * The file a URL path names under the directory, by its real path, or nothing when it is outside the prefix or the
 * directory. A corpus is other people's files: a link in it that leads out of the directory names no file here.
 */
function fileOf(directory, prefix, urlPath) {
  let path
  try {
    path = decodeURIComponent(urlPath)
  } catch {
    return undefined
  }
  if (!path.startsWith(prefix)) return undefined
  const target = join(directory, path.slice(prefix.length))
  if (target !== directory && !target.startsWith(directory + sep)) return undefined
  const file = isDirectory(target) ? join(target, INDEX) : target
  if (!isFile(file)) return undefined
  const real = realpathSync(file)
  return real.startsWith(directory + sep) ? real : undefined
}

/** The URL path of a request, as it was written (not decoded), or nothing when the request's URL cannot be read. */
function pathnameOf(request) {
  try {
    return new URL(request.url, ORIGIN).pathname
  } catch {
    return undefined
  }
}

/** Answers with a status and a text, or with none. */
function reply(response, status, text) {
  response.statusCode = status
  response.end(text)
}

/** Answers with a body of a type, and with none to a `HEAD`. */
function send(request, response, type, body) {
  response.setHeader("content-type", type)
  response.setHeader("content-length", body.length)
  response.end(request.method === "HEAD" ? undefined : body)
}

/**
 * The part of a file of `size` bytes that a `Range` header asks for, as `{ start, end }` (both included), or
 * `UNSATISFIABLE` when no byte of the file is in it, or nothing when the whole file is to be sent. Only one range of
 * bytes is read, as `bytes=<start>-<end>`, `bytes=<start>-` or `bytes=-<length>`; any other header is ignored. A
 * browser asks for the file of an `audio` or `video` element by range, and a server that answers in full leaves the
 * element loading: the page's network never goes quiet, and a check of the page waits ten seconds more for each load
 * (measured: 10.9 seconds against 1.3).
 */
function rangeOf(header, size) {
  const match = RANGE.exec(header ?? "")
  if (match === null) return undefined
  const [, first, last] = match
  if (first === "" && last === "") return undefined
  if (first === "") {
    const length = Number(last)
    return length === 0 || size === 0 ? UNSATISFIABLE : { start: Math.max(0, size - length), end: size - 1 }
  }
  const start = Number(first)
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1)
  return start >= size || start > end ? UNSATISFIABLE : { start, end }
}

/** Answers with the bytes of a file, or with the part of them that the request's `Range` header asks for. */
function sendFile(request, response, type, body) {
  response.setHeader("accept-ranges", "bytes")
  const range = rangeOf(request.headers.range, body.length)
  if (range === undefined) return send(request, response, type, body)
  if (range === UNSATISFIABLE) {
    response.setHeader("content-range", `bytes */${body.length}`)
    return reply(response, RANGE_NOT_SATISFIABLE)
  }
  response.statusCode = PARTIAL
  response.setHeader("content-range", `bytes ${range.start}-${range.end}/${body.length}`)
  return send(request, response, type, body.subarray(range.start, range.end + 1))
}

/**
 * A handler for the files of a directory that is there, under the URL path `prefix` (it starts and ends with `/`).
 * It answers a request whose path is under the prefix and gives `true`; any other request it leaves alone and gives
 * `false`. A path that leaves the directory, one that cannot be read and a missing file are all not found; a path
 * that names a directory serves its `index.html`; a method other than GET and HEAD is not allowed. A file is sent
 * whole, or by the range its request asks for (see `rangeOf`). With `change`, each file about to be sent goes through
 * `change(url, type, body)` first, with the request's `URL`, the content type and the bytes of the file; what it gives
 * is sent instead (a range is taken of those bytes), and `undefined` is not found.
 */
export function filesHandler(directory, { prefix = "/", change } = {}) {
  const base = realpathSync(resolve(directory))
  return (request, response) => {
    const pathname = pathnameOf(request)
    if (pathname === undefined || !pathname.startsWith(prefix)) return false
    if (!METHODS.includes(request.method)) {
      reply(response, NOT_ALLOWED)
      return true
    }
    const file = fileOf(base, prefix, pathname)
    const type = file === undefined ? undefined : (TYPES[extname(file).toLowerCase()] ?? UNKNOWN_TYPE)
    const body = file === undefined ? undefined : readFileSync(file)
    const sent = change === undefined || body === undefined ? body : change(new URL(request.url, ORIGIN), type, body)
    if (sent === undefined) reply(response, NOT_FOUND, NOT_HERE)
    else sendFile(request, response, type, sent)
    return true
  }
}

/**
 * A handler for pages that are made, not kept in files: `pages` is a `Map` from the URL path of a page, which is
 * under `prefix`, to its HTML text. It answers as `filesHandler` does: a path under the prefix that is no page is not
 * found, and a request outside the prefix is left alone. It sends each page whole: no browser asks for a part of one.
 */
export function pagesHandler(prefix, pages) {
  return (request, response) => {
    const pathname = pathnameOf(request)
    if (pathname === undefined || !pathname.startsWith(prefix)) return false
    if (!METHODS.includes(request.method)) {
      reply(response, NOT_ALLOWED)
      return true
    }
    let html
    try {
      html = pages.get(decodeURIComponent(pathname))
    } catch {
      html = undefined
    }
    if (html === undefined) reply(response, NOT_FOUND, NOT_HERE)
    else send(request, response, TYPES[".html"], Buffer.from(html))
    return true
  }
}

/** A server, not yet listening, that asks each handler in turn and answers 404 when none took the request. */
export function serveAll(handlers) {
  return http.createServer((request, response) => {
    if (!handlers.some((handler) => handler(request, response))) reply(response, NOT_FOUND, NOT_HERE)
  })
}

/**
 * A server, not yet listening, for the files of a directory that is there, under the URL path `prefix` (it starts
 * and ends with `/`), and nothing outside it.
 */
export function serveFiles(directory, { prefix = "/" } = {}) {
  return serveAll([filesHandler(directory, { prefix })])
}
