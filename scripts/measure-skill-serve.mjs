import { cpSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { firstLine } from "./measure-shared.mjs"
import { serveFiles } from "./measure-serve.mjs"
import { CASE_NAME } from "./measure-skill-cases.mjs"

/** What stands in a project's README for the address its pages are served at. */
export const PREVIEW_PLACEHOLDER = "http://preview.invalid/"

/** The address a server of a working directory listens on. */
export const HOST = "127.0.0.1"
/** The port that lets the system choose one. */
const ANY_PORT = 0
/** The file of a project in which the placeholder is replaced. */
const README = "README.md"
/** The method that is answered. */
const METHOD = "GET"
/** The origin a request's path is read against, to make a `URL` of it. */
const ORIGIN = "http://localhost"
/** The query parameter that names the directory to make a project. */
const DIRECTORY_PARAMETER = "dir"
/** The type of every answer. */
const TEXT_TYPE = "text/plain; charset=utf-8"
/** The status codes of the answers. */
const STATUS = Object.freeze({
  ok: 200,
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  notAllowed: 405,
  conflict: 409,
  failed: 500,
})
/** The texts of the answers that refuse a request. */
const REFUSAL = Object.freeze({
  notAllowed: "method not allowed",
  notFound: "not found",
  forbidden: "forbidden",
  noDirectory: "no such directory",
  notEmpty: "the directory is not empty",
})
/** The text of an answer to a failure whose error has no message. */
const FAILED_TEXT = "failed"

/** Answers with a status and a plain text. */
function reply(response, status, text) {
  response.statusCode = status
  response.setHeader("content-type", TEXT_TYPE)
  response.end(text)
}

/** The URL of a request, or nothing when it cannot be read. */
function urlOf(request) {
  try {
    return new URL(request.url, ORIGIN)
  } catch {
    return undefined
  }
}

/** The case named by a path of the form `/<token>/<case>`, or nothing for any other path. */
function caseOf(pathname, token) {
  const parts = pathname.split("/")
  if (parts.length !== 3 || parts[0] !== "" || parts[1] !== token) return undefined
  return CASE_NAME.test(parts[2]) ? parts[2] : undefined
}

/** Whether the path is an existing directory. */
function isDirectory(path) {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
}

/** Starts a server on a port of its own and gives that port. */
function start(server) {
  return new Promise((done, fail) => {
    server.once("error", fail)
    server.listen(ANY_PORT, HOST, () => done(server.address().port))
  })
}

/** Closes a server and the connections it still holds. */
function stop(server) {
  server.closeAllConnections()
  server.close()
}

/** The first line of an error's message, or the text of a failure when it has none. */
function failureText(error) {
  return firstLine(error?.message ?? "") || FAILED_TEXT
}

/**
 * The working directories of a batch's runs. `project` is the absolute path of the directory every run starts from, or
 * a function that gives, for the name of a case, the absolute paths of the directories to copy in order (a later one
 * overwrites the files of an earlier one); when it gives nothing or an empty list, the case is answered as an unknown
 * path. `token` is the secret that a request's path begins with. It gives `{ handler, made, close }`: `handler` is a
 * handler for `http.createServer` that answers `GET /<token>/<case>?dir=<directory>` by copying the project into the
 * empty directory, serving the directory on a port of its own, putting that address in the directory's README in
 * place of `PREVIEW_PLACEHOLDER` once every directory is copied, and answering with the address; `made` holds
 * `{ case, directory, address }` of each directory made, in order; `close` closes every server the handler started.
 */
export function workspaces(project, token) {
  const made = []
  const servers = []

  const handle = async (request, response) => {
    if (request.method !== METHOD) return reply(response, STATUS.notAllowed, REFUSAL.notAllowed)
    if (request.headers.host !== `${HOST}:${request.socket.localPort}`)
      return reply(response, STATUS.forbidden, REFUSAL.forbidden)
    const url = urlOf(request)
    const name = url === undefined ? undefined : caseOf(url.pathname, token)
    if (name === undefined) return reply(response, STATUS.notFound, REFUSAL.notFound)
    const sources = typeof project === "function" ? project(name) : [project]
    if (!Array.isArray(sources) || sources.length === 0) return reply(response, STATUS.notFound, REFUSAL.notFound)
    const directory = url.searchParams.get(DIRECTORY_PARAMETER)
    if (directory === null || !isAbsolute(directory) || !isDirectory(directory)) {
      return reply(response, STATUS.badRequest, REFUSAL.noDirectory)
    }
    if (readdirSync(directory).length > 0) return reply(response, STATUS.conflict, REFUSAL.notEmpty)
    let server
    try {
      for (const source of sources) cpSync(source, directory, { recursive: true })
      server = serveFiles(directory)
      const address = `http://${HOST}:${await start(server)}/`
      servers.push(server)
      const readme = join(directory, README)
      if (existsSync(readme)) {
        writeFileSync(readme, readFileSync(readme, "utf8").replaceAll(PREVIEW_PLACEHOLDER, address))
      }
      made.push({ case: name, directory, address })
      return reply(response, STATUS.ok, address)
    } catch (error) {
      if (server !== undefined) {
        const at = servers.indexOf(server)
        if (at >= 0) servers.splice(at, 1)
        stop(server)
      }
      return reply(response, STATUS.failed, failureText(error))
    }
  }

  const handler = async (request, response) => {
    try {
      await handle(request, response)
    } catch (error) {
      if (!response.headersSent) reply(response, STATUS.failed, failureText(error))
      else response.end()
    }
  }

  const close = () => {
    for (const server of servers.splice(0)) stop(server)
  }

  return { handler, made, close }
}
