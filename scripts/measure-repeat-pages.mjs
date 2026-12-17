import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  PREFIXES as FOCUS_PREFIXES,
  handlerOf as focusHandlerOf,
  listPages as focusListPages,
} from "./measure-focus-pages.mjs"
import { VIEWPORTS, WINDOW } from "./measure-load.mjs"
import { CASES_PREFIX as OVERFLOW_PREFIX } from "./measure-overflow-pages.mjs"
import { byPage, urlOf } from "./measure-pages.mjs"
import { pagesHandler } from "./measure-serve.mjs"

/** The kinds of pages, in the order the report gives them. */
export const KINDS = ["act", "focus", "overflow", "fade", "bootstrap3", "mdn", "govuk"]
/** The URL path each kind's pages are served under. */
export const PREFIXES = {
  ...FOCUS_PREFIXES,
  focus: FOCUS_PREFIXES.cases,
  overflow: OVERFLOW_PREFIX,
  fade: "/cases/fade/",
}
/** The corpus each kind needs; the written cases need none. */
export const CORPUS_OF = { act: "act", bootstrap3: "bootstrap3", mdn: "mdn", govuk: "govuk" }
/** The one viewport the pages of the ACT corpus are read at. */
export const DESKTOP_ONLY = [WINDOW]
/** The viewport each kind's pages are read at when the checks repeat; the others have both. */
const VIEWPORTS_OF = { act: DESKTOP_ONLY }
/** The ending of the path of a page. */
export const PAGE_ENDING = ".html"

/** The viewports a kind's pages are loaded at. */
export const viewportsOf = (kind) => VIEWPORTS_OF[kind] ?? VIEWPORTS

/** The pages grouped by the viewports they are loaded at, `{ viewports, pages }`, in the order the groups are first met. */
export function groupByViewports(pages) {
  const groups = new Map()
  for (const page of pages) {
    const viewports = viewportsOf(page.kind)
    const key = viewports.join(" ")
    if (!groups.has(key)) groups.set(key, { viewports, pages: [] })
    groups.get(key).pages.push(page)
  }
  return [...groups.values()]
}

/** The page of each written case, `{ kind, page }`, under the kind's prefix. */
const casesPages = (kind, cases) => cases.map((one) => ({ kind, page: `${PREFIXES[kind]}${one.name}${PAGE_ENDING}` }))

/**
 * The pages of one kind, sorted by their paths: `{ kind, page }`, where `page` is the URL path the server gives it.
 * `source` is the corpus's directory (for `act`, the directory of its test cases) and, for `focus`, `overflow` and
 * `fade`, `{ cases, pageOf }`, the written cases and the function that makes the page of one. The pages of `act` are
 * every test case of the corpus whose path ends in `.html`, once each.
 */
export function listPages(kind, source) {
  if (kind === "act") {
    const { testcases } = JSON.parse(readFileSync(join(source, "testcases.json"), "utf8"))
    const paths = new Set(testcases.map((one) => one.relativePath).filter((path) => path.endsWith(PAGE_ENDING)))
    return [...paths].map((path) => ({ kind, page: `${PREFIXES.act}${path}` })).sort(byPage)
  }
  if (kind === "focus" || kind === "overflow" || kind === "fade") return casesPages(kind, source.cases).sort(byPage)
  if (!KINDS.includes(kind)) throw new Error(`not a kind of page: ${kind}`)
  return focusListPages(kind, source).map((one) => ({ kind, page: one.page }))
}

/** The handler that serves the pages of one kind; `source` is as in `listPages`. */
export function handlerOf(kind, source) {
  if (kind === "focus") return focusHandlerOf("cases", source)
  if (kind !== "overflow" && kind !== "fade") return focusHandlerOf(kind, source)
  const prefix = PREFIXES[kind]
  return pagesHandler(
    prefix,
    new Map(source.cases.map((one) => [`${prefix}${one.name}${PAGE_ENDING}`, source.pageOf(one)])),
  )
}

/** The `{ name, url }` a call takes for a page. */
export const sentOf = ({ name, url }) => ({ name, url })

/** The pages with the address each is served at under `origin`, and the name `p<index>` it has in a call. */
export function nameAll(pages, origin) {
  return pages.map((one, at) => ({ ...one, url: urlOf(origin, one.page), name: `p${at}` }))
}
