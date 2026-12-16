import { readdirSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { filesHandler } from "./measure-serve.mjs"

/** The kinds of real pages, in the order the reports give them: one for each corpus of pages. */
export const CORPUS_KINDS = ["bootstrap3", "mdn", "govuk"]
/** The URL path each kind's pages are served under. */
export const CORPUS_PREFIXES = {
  bootstrap3: "/corpus/bootstrap3/",
  mdn: "/corpus/mdn/",
  govuk: "/corpus/govuk/",
}
/** The directories of the audit's corpus whose pages are measured, directly under the corpus. */
const GOVUK_DIRECTORIES = ["tests", "example-pages"]

/** The order of two pages by their paths, by their code units, which is the same on every machine. */
export const byPage = (one, other) => (one.page < other.page ? -1 : one.page > other.page ? 1 : 0)

/** The path of a file under a directory, written with `/`. */
const slashed = (directory, file) => relative(directory, file).split(sep).join("/")

/** Whether the path is a directory. */
const isDirectory = (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true

/**
 * The `.html` files of a directory of the corpus, as paths under the corpus: those directly in it, or at any depth
 * when `deep`; none when it is not there.
 */
function htmlIn(root, name, deep) {
  const directory = join(root, name)
  if (!isDirectory(directory)) return []
  const entries = readdirSync(directory, { recursive: deep, withFileTypes: true })
  return entries
    .filter((one) => one.isFile() && one.name.endsWith(".html"))
    .map((one) => slashed(root, join(one.parentPath, one.name)))
}

/** The page of each `docs/examples/<name>/index.html` of the Bootstrap corpus. */
function bootstrapPaths(root) {
  const examples = join(root, "docs", "examples")
  if (!isDirectory(examples)) return []
  return readdirSync(examples, { withFileTypes: true })
    .filter((one) => one.isDirectory())
    .map((one) => `docs/examples/${one.name}/index.html`)
    .filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true)
}

/** The pages of one of the `CORPUS_KINDS`, sorted by their paths: `{ kind, page }`, `page` the URL path the server gives it. */
export function listCorpusPages(kind, directory) {
  const prefix = CORPUS_PREFIXES[kind]
  const plain = (paths) => paths.map((path) => ({ kind, page: `${prefix}${path}` }))
  let pages
  if (kind === "bootstrap3") pages = plain(bootstrapPaths(directory))
  else if (kind === "mdn") pages = plain(htmlIn(directory, "", true))
  else if (kind === "govuk") pages = plain(GOVUK_DIRECTORIES.flatMap((name) => htmlIn(directory, name, false)))
  else throw new Error(`not a kind of page: ${kind}`)
  return pages.sort(byPage)
}

/**
 * The handler that serves the files of a corpus's directory under the prefix of its kind; `change` is the one of
 * `filesHandler`, when the files are to be changed on their way.
 */
export function corpusHandler(kind, directory, { change } = {}) {
  return filesHandler(directory, { prefix: CORPUS_PREFIXES[kind], change })
}

/** The URL of a page of the server at `origin`: its path with each part encoded. */
export function urlOf(origin, page) {
  return `${origin}${page.split("/").map(encodeURIComponent).join("/")}`
}
