import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { filesHandler, pagesHandler } from "./measure-serve.mjs"

/** The kinds of pages, in the order the report gives them. */
export const KINDS = ["act", "cases", "bootstrap3", "mdn", "govuk"]
/** The URL path each kind's pages are served under. */
export const PREFIXES = {
  act: "/WAI/content-assets/wcag-act-rules/",
  cases: "/cases/focus/",
  bootstrap3: "/corpus/bootstrap3/",
  mdn: "/corpus/mdn/",
  govuk: "/corpus/govuk/",
}
/** Where the ACT corpus keeps the test cases, under its directory. */
export const ACT_PATH = ["content-assets", "wcag-act-rules"]
/** The ACT rule whose test cases are measured: an element in the sequential focus order has visible focus. */
const ACT_RULE = "oj04fd"
/** The pages of the audit of accessibility tools whose own `tests.json` names them as failures of visible focus. */
const GOVUK_FAILING = new Set([
  "/corpus/govuk/tests/colour-and-contrast-focus-not-visible.html",
  "/corpus/govuk/tests/keyboard-access-keyboard-focus-is-not-indicated-visually.html",
])
/** The directories of the audit's corpus whose pages are measured, directly under the corpus. */
const GOVUK_DIRECTORIES = ["tests", "example-pages"]

/** The order of two texts by their code units, which is the same on every machine. */
const byPage = (one, other) => (one.page < other.page ? -1 : one.page > other.page ? 1 : 0)

/** The path of a file under a directory, written with `/`. */
const slashed = (directory, file) => relative(directory, file).split(sep).join("/")

/** The `.html` files directly in a directory of the corpus, as paths under the corpus; none when it is not there. */
function htmlIn(root, name, deep) {
  const directory = join(root, name)
  if (statSync(directory, { throwIfNoEntry: false })?.isDirectory() !== true) return []
  const entries = readdirSync(directory, { recursive: deep, withFileTypes: true })
  return entries
    .filter((one) => one.isFile() && one.name.endsWith(".html"))
    .map((one) => slashed(root, join(one.parentPath, one.name)))
}

/** The page of each `docs/examples/<name>/index.html` of the Bootstrap corpus. */
function bootstrapPaths(root) {
  const examples = join(root, "docs", "examples")
  if (statSync(examples, { throwIfNoEntry: false })?.isDirectory() !== true) return []
  return readdirSync(examples, { withFileTypes: true })
    .filter((one) => one.isDirectory())
    .map((one) => `docs/examples/${one.name}/index.html`)
    .filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true)
}

/**
 * The pages of one kind, sorted by their paths: `{ kind, page, expects? }`, where `page` is the URL path the server
 * gives it. `source` is the corpus's directory (for `act`, the directory of its test cases) and, for `cases`,
 * `{ cases, pageOf }`, the written cases and the function that makes the page of one. A page of `cases` also carries
 * the `labels` of its stops, `{ id, shows }`.
 */
export function listPages(kind, source) {
  const prefix = PREFIXES[kind]
  const plain = (paths) => paths.map((path) => ({ kind, page: `${prefix}${path}` }))
  let pages
  if (kind === "act") {
    const { testcases } = JSON.parse(readFileSync(join(source, "testcases.json"), "utf8"))
    pages = testcases
      .filter((one) => one.ruleId === ACT_RULE)
      .map((one) => ({ kind, page: `${prefix}${one.relativePath}`, expects: one.expected }))
  } else if (kind === "cases") {
    pages = source.cases.map((one) => ({
      kind,
      page: `${prefix}${one.name}.html`,
      labels: one.stops.map(({ id, shows }) => ({ id, shows })),
    }))
  } else if (kind === "bootstrap3") pages = plain(bootstrapPaths(source))
  else if (kind === "mdn") pages = plain(htmlIn(source, "", true))
  else if (kind === "govuk") {
    const found = plain(GOVUK_DIRECTORIES.flatMap((name) => htmlIn(source, name, false)))
    pages = found.map((one) => (GOVUK_FAILING.has(one.page) ? { ...one, expects: "failed" } : one))
  } else throw new Error(`not a kind of page: ${kind}`)
  return pages.sort(byPage)
}

/** The handler that serves the pages of one kind; `source` is as in `listPages`. */
export function handlerOf(kind, source) {
  const prefix = PREFIXES[kind]
  if (kind !== "cases") return filesHandler(source, { prefix })
  return pagesHandler(prefix, new Map(source.cases.map((one) => [`${prefix}${one.name}.html`, source.pageOf(one)])))
}

/** The URL of a page of the server at `origin`: its path with each part encoded. */
export function urlOf(origin, page) {
  return `${origin}${page.split("/").map(encodeURIComponent).join("/")}`
}
