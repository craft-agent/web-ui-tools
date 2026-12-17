import { readFileSync } from "node:fs"
import http from "node:http"
import { join } from "node:path"
import { filesHandler, serveAll } from "./measure-serve.mjs"
import { BUILDS_DIR, SESSIONS_FILE, readKept, writeKept } from "./measure-skill-build-collect.mjs"

/** The file of a batch's directory that holds a person's choices. */
export const CHOICES_FILE = "choices.json"

/** The URL path under which the results are served, before an id. */
const BUILDS_PREFIX = "/b/"
/** What an id of a result is made of. */
const ID_FORM = /^[A-Za-z0-9_-]+$/
/** The origin a request's path is read against, to make a `URL` of it. */
const ORIGIN = "http://localhost"
/** The content types of the answers. */
const JSON_TYPE = "application/json; charset=utf-8"
const HTML_TYPE = "text/html; charset=utf-8"
const TEXT_TYPE = "text/plain; charset=utf-8"
/** The type a request that records a choice must carry. */
const REQUEST_TYPE = "application/json"
/** The most bytes of the body of a request that records a choice. */
export const MAX_BODY_BYTES = 20_000
/** The choices a pair may be given. */
const CHOICES = Object.freeze(["a", "b", "none"])
/** What a result's page may load: nothing from another host. */
export const RESULT_POLICY = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:"
/** The headers of every answer of the server of the results. */
const RESULT_HEADERS = Object.freeze({
  "cache-control": "no-store",
  "content-security-policy": RESULT_POLICY,
  "x-content-type-options": "nosniff",
})
/** The status codes of the answers. */
const STATUS = Object.freeze({
  ok: 200,
  badRequest: 400,
  notFound: 404,
  notAllowed: 405,
  tooLarge: 413,
  unsupportedType: 415,
})
/** The texts of the answers that refuse a request. */
const REFUSAL = Object.freeze({
  notFound: "not here",
  notAllowed: "method not allowed",
  badRequest: "bad request",
  tooLarge: "body too large",
  unsupportedType: "send JSON",
})

/** Answers with a status and a plain text. */
function refuse(response, status, text) {
  response.statusCode = status
  response.setHeader("content-type", TEXT_TYPE)
  response.end(text)
}

/** Answers with a value as JSON. */
function sendJson(response, value) {
  const body = Buffer.from(JSON.stringify(value))
  response.statusCode = STATUS.ok
  response.setHeader("content-type", JSON_TYPE)
  response.setHeader("content-length", body.length)
  response.end(body)
}

/** The path of a request, as it was written, or nothing when the URL cannot be read. */
function pathnameOf(request) {
  try {
    return new URL(request.url, ORIGIN).pathname
  } catch {
    return undefined
  }
}

/** The ids of the results a blind part uses. */
function usedIds(blind) {
  return new Set(blind.pairs.flatMap((pair) => [pair.start, pair.a, pair.b]))
}

/**
 * The server of the results: `/b/<id>/<path>` is `<path>` of the directory `key.ids[id]` names. Not yet listening. An
 * id of a build is served from `dir/builds/<task>/<arm>-<n>`, an id of a start from `<projects>/<project of the task>`;
 * only the ids that `blind` uses are served.
 */
export function buildsServer({ dir, projects, blind, key }) {
  const used = usedIds(blind)
  const { tasks } = JSON.parse(readFileSync(join(dir, SESSIONS_FILE), "utf8"))
  const projectOf = new Map(tasks.map((task) => [task.id, task.project]))
  const handlers = new Map()

  const directoryOf = (id) => {
    const source = key.ids[id]
    if (!used.has(id) || source === undefined) return undefined
    if (source.start === true) {
      const project = projectOf.get(source.task)
      return project === undefined ? undefined : join(projects, project)
    }
    return join(dir, BUILDS_DIR, source.task, `${source.arm}-${source.index + 1}`)
  }

  const handlerOf = (id) => {
    if (!handlers.has(id)) {
      let handler
      try {
        const directory = directoryOf(id)
        if (directory !== undefined) handler = filesHandler(directory, { prefix: `${BUILDS_PREFIX}${id}/` })
      } catch {
        handler = undefined
      }
      handlers.set(id, handler)
    }
    return handlers.get(id)
  }

  const handle = (request, response) => {
    for (const [name, value] of Object.entries(RESULT_HEADERS)) response.setHeader(name, value)
    const pathname = pathnameOf(request)
    if (pathname === undefined || !pathname.startsWith(BUILDS_PREFIX)) return false
    const id = pathname.slice(BUILDS_PREFIX.length).split("/", 1)[0]
    if (!ID_FORM.test(id)) return false
    return handlerOf(id)?.(request, response) ?? false
  }
  return serveAll([handle])
}

/** Reads the choices of `dir` so far, `{}` when the file is missing. */
const readChoices = (dir) => readKept(dir, CHOICES_FILE) ?? {}

/** The body of a request, or nothing when it is over the limit. */
function bodyOf(request) {
  return new Promise((done, fail) => {
    const chunks = []
    let size = 0
    request.on("data", (chunk) => {
      size += chunk.length
      if (size <= MAX_BODY_BYTES) chunks.push(chunk)
    })
    request.on("end", () => done(size > MAX_BODY_BYTES ? undefined : Buffer.concat(chunks).toString("utf8")))
    request.on("error", fail)
  })
}

/** Whether the request's content type is JSON, whatever parameters it has. */
function isJson(request) {
  return (request.headers["content-type"] ?? "").split(";", 1)[0].trim().toLowerCase() === REQUEST_TYPE
}

/** The choice a body holds, as `{ pair, choice, note }`, or nothing when it is not one for a pair of `blind`. */
function choiceOf(text, pairIds) {
  let body
  try {
    body = JSON.parse(text)
  } catch {
    return undefined
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return undefined
  const { pair, choice, note = "" } = body
  if (typeof pair !== "string" || !pairIds.has(pair)) return undefined
  if (!CHOICES.includes(choice) || typeof note !== "string") return undefined
  return { pair, choice, note }
}

/**
 * The server of the page a person compares on. Not yet listening. `GET /` gives the file `pageFile`, `GET /blind.json`
 * the pairs and the origin of the server of the results, `GET /choices.json` the choices so far, and `POST /choice`
 * records one in `dir/choices.json`. Nothing else of `dir` is reachable. `translations` maps a task's id to its
 * translations of the request, and each pair is given those of its task (`{}` when it has none).
 */
export function compareServer({ dir, pageFile, blind, buildsOrigin, translations = {} }) {
  const pairs = blind.pairs.map((pair) => ({
    ...pair,
    translations: Object.hasOwn(translations, pair.task) ? translations[pair.task] : {},
  }))
  const pairIds = new Set(blind.pairs.map((pair) => pair.id))
  const routes = {
    "/": (response) => {
      const page = readFileSync(pageFile)
      response.statusCode = STATUS.ok
      response.setHeader("content-type", HTML_TYPE)
      response.setHeader("content-length", page.length)
      response.end(page)
    },
    "/blind.json": (response) => sendJson(response, { pairs, origin: buildsOrigin }),
    "/choices.json": (response) => sendJson(response, readChoices(dir)),
  }

  const record = async (request, response) => {
    if (!isJson(request)) return refuse(response, STATUS.unsupportedType, REFUSAL.unsupportedType)
    if (Number(request.headers["content-length"]) > MAX_BODY_BYTES) {
      return refuse(response, STATUS.tooLarge, REFUSAL.tooLarge)
    }
    const text = await bodyOf(request)
    if (text === undefined) return refuse(response, STATUS.tooLarge, REFUSAL.tooLarge)
    const choice = choiceOf(text, pairIds)
    if (choice === undefined) return refuse(response, STATUS.badRequest, REFUSAL.badRequest)
    const choices = readChoices(dir)
    choices[choice.pair] = { choice: choice.choice, note: choice.note, at: new Date().toISOString() }
    writeKept(dir, CHOICES_FILE, choices)
    return sendJson(response, choices)
  }

  const handle = async (request, response) => {
    response.setHeader("cache-control", "no-store")
    const pathname = pathnameOf(request)
    if (pathname === "/choice") {
      if (request.method !== "POST") return refuse(response, STATUS.notAllowed, REFUSAL.notAllowed)
      return record(request, response)
    }
    const route = pathname === undefined ? undefined : Object.hasOwn(routes, pathname) ? routes[pathname] : undefined
    if (route === undefined) return refuse(response, STATUS.notFound, REFUSAL.notFound)
    if (request.method !== "GET") return refuse(response, STATUS.notAllowed, REFUSAL.notAllowed)
    return route(response)
  }

  return http.createServer((request, response) => {
    handle(request, response).catch(() => {
      if (response.headersSent) response.end()
      else refuse(response, STATUS.badRequest, REFUSAL.badRequest)
    })
  })
}
