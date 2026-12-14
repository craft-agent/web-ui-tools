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

/**
 * A server, not yet listening, for the files of a directory that is there, under the URL path `prefix` (it starts
 * and ends with `/`), and nothing outside it. A path that leaves the directory, one that cannot be read and a
 * missing file are all not found; a path that names a directory serves its `index.html`.
 */
export function serveFiles(directory, { prefix = "/" } = {}) {
  const base = realpathSync(resolve(directory))
  return http.createServer((request, response) => {
    if (!METHODS.includes(request.method)) {
      response.statusCode = NOT_ALLOWED
      response.end()
      return
    }
    let file
    try {
      file = fileOf(base, prefix, new URL(request.url, "http://localhost").pathname)
    } catch {
      file = undefined
    }
    if (file === undefined) {
      response.statusCode = NOT_FOUND
      response.end(NOT_HERE)
      return
    }
    const body = readFileSync(file)
    response.setHeader("content-type", TYPES[extname(file).toLowerCase()] ?? UNKNOWN_TYPE)
    response.setHeader("content-length", body.length)
    response.end(request.method === "HEAD" ? undefined : body)
  })
}
