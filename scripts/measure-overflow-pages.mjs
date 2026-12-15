import { PLACES } from "./measure-overflow-causes.mjs"
import { CLASS } from "./measure-overflow-oracle.mjs"
import { TOUCH } from "./measure-load.mjs"
import { CORPUS_KINDS, byPage, corpusHandler, listCorpusPages } from "./measure-pages.mjs"
import { pagesHandler } from "./measure-serve.mjs"

/** The kinds of pages, in the order the report gives them: the written cases, then the real pages. */
export const KINDS = ["cases", ...CORPUS_KINDS]
/** The URL path the written cases are served under. */
export const CASES_PREFIX = "/cases/overflow/"

/**
 * The pages of one kind, sorted by their paths: `{ kind, page, labels? }`, `page` the URL path the server gives it.
 * `source` is a corpus's directory and, for `cases`, `{ cases, pageOf }`, the written cases and the function that makes
 * the page of one. A page of `cases` carries the `labels` of its case: `{ desktop, phone, cause, why }`.
 */
export function listPages(kind, source) {
  if (kind !== "cases") return listCorpusPages(kind, source)
  return source.cases
    .map((one) => ({
      kind,
      page: `${CASES_PREFIX}${one.name}.html`,
      labels: { desktop: one.desktop, phone: one.phone, cause: one.cause, why: one.why },
    }))
    .sort(byPage)
}

/** The handler that serves the pages of one kind; `source` is as in `listPages`, `change` as in `corpusHandler`. */
export function handlerOf(kind, source, { change } = {}) {
  if (kind !== "cases") return corpusHandler(kind, source, { change })
  return pagesHandler(
    CASES_PREFIX,
    new Map(source.cases.map((one) => [`${CASES_PREFIX}${one.name}.html`, source.pageOf(one)])),
  )
}

/** Every page at every viewport: `{ kind, page, viewport, labels? }`, a page's loads together. */
export const loadsOf = (pages, viewports) =>
  pages.flatMap((page) => viewports.map((viewport) => ({ ...page, viewport })))

/**
 * The loads that get causes, from the records of the plain loads: the real pages whose load at the touch viewport ran
 * on both sides and which the oracle called `fits` and not shrunk, each with every one of `causes` at both places.
 * A load is `{ kind, page, viewport, added: { cause, at }, already }`, `already` how many findings of the overflow
 * check, of either rule, the plain load had.
 */
export function causeLoads(records, causes) {
  return records
    .filter(
      (one) =>
        CORPUS_KINDS.includes(one.kind) &&
        one.viewport === TOUCH &&
        one.oracle.ran &&
        one.check.ran &&
        one.oracle.class === CLASS.fits &&
        !one.oracle.shrunk,
    )
    .flatMap((one) =>
      causes.flatMap((cause) =>
        PLACES.map((at) => ({
          kind: one.kind,
          page: one.page,
          viewport: one.viewport,
          added: { cause, at },
          already: one.check.findings.length,
        })),
      ),
    )
}
