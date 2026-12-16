import { readFileSync } from "node:fs"
import { join } from "node:path"
import { CORPUS_KINDS, CORPUS_PREFIXES, byPage, corpusHandler, listCorpusPages } from "./measure-pages.mjs"
import { filesHandler, pagesHandler } from "./measure-serve.mjs"

/** The kinds of pages, in the order the report gives them. */
export const KINDS = ["act", "cases", ...CORPUS_KINDS]
/** The URL path each kind's pages are served under. */
export const PREFIXES = {
  act: "/WAI/content-assets/wcag-act-rules/",
  cases: "/cases/focus/",
  ...CORPUS_PREFIXES,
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

/**
 * The pages of one kind, sorted by their paths: `{ kind, page, expects? }`, where `page` is the URL path the server
 * gives it. `source` is the corpus's directory (for `act`, the directory of its test cases) and, for `cases`,
 * `{ cases, pageOf }`, the written cases and the function that makes the page of one. A page of `cases` also carries
 * the `labels` of its stops, `{ id, shows }`.
 */
export function listPages(kind, source) {
  const prefix = PREFIXES[kind]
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
  } else {
    const found = listCorpusPages(kind, source)
    pages = found.map((one) => (GOVUK_FAILING.has(one.page) ? { ...one, expects: "failed" } : one))
  }
  return pages.sort(byPage)
}

/** The handler that serves the pages of one kind; `source` is as in `listPages`. */
export function handlerOf(kind, source) {
  const prefix = PREFIXES[kind]
  if (kind === "act") return filesHandler(source, { prefix })
  if (kind !== "cases") return corpusHandler(kind, source)
  return pagesHandler(prefix, new Map(source.cases.map((one) => [`${prefix}${one.name}.html`, source.pageOf(one)])))
}
