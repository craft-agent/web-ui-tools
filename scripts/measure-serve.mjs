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
 * A handler for the files of a directory that is there, under the URL path `prefix` (it starts and ends with `/`).
 * It answers a request whose path is under the prefix and gives `true`; any other request it leaves alone and gives
 * `false`. A path that leaves the directory, one that cannot be read and a missing file are all not found; a path
 * that names a directory serves its `index.html`; a method other than GET and HEAD is not allowed. With `change`, each
 * file about to be sent goes through `change(url, type, body)` first, with the request's `URL`, the content type and
 * the bytes of the file; what it gives is sent instead, and `undefined` is not found.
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
    else send(request, response, type, sent)
    return true
  }
}

/**
 * A handler for pages that are made, not kept in files: `pages` is a `Map` from the URL path of a page, which is
 * under `prefix`, to its HTML text. It answers as `filesHandler` does: a path under the prefix that is no page is not
 * found, and a request outside the prefix is left alone.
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
