import { cut } from "../../describe"
import { MAX_EXCERPT } from "../limits"
import type { Severity } from "../schemas"
import { collapsed } from "./collapse"
import type { FindingOfLoad, PageCheckSpec } from "./spec"
import { errorAnswers } from "./status"

const CHECK = "requests"
/** What a page that did not get ready says when the driver gave no detail. */
const PAGE_FAILED_TEXT = "The page did not get ready."

function findingOf(rule: string, severity: Severity, excerpt: string): FindingOfLoad {
  return { check: CHECK, rule, severity, excerpt: cut(excerpt, MAX_EXCERPT) }
}

/** A page that failed or answered with an HTTP error (`fail`), and a subresource that failed or did (`warn`). */
export const requestsCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: false,
  run({ load, reply }) {
    const findings: FindingOfLoad[] = []
    if (reply.outcome === "load_failed") {
      findings.push(findingOf("page_failed", "fail", reply.detail ?? PAGE_FAILED_TEXT))
    }
    for (const { status, url } of errorAnswers(reply, load.page.url)) {
      findings.push(findingOf("page_status", "fail", `HTTP ${status} ${url}`))
    }
    for (const { status, url } of reply.http_failures) {
      findings.push(findingOf("subresource_status", "warn", `HTTP ${status} ${url}`))
    }
    for (const { error, url } of reply.failed_requests) {
      findings.push(findingOf("subresource_failed", "warn", `${error} ${url}`))
    }
    const fail = reply.cut.went_on_statuses ?? 0
    const warn = (reply.cut.http_failures ?? 0) + (reply.cut.failed_requests ?? 0)
    return { ran: true, findings: collapsed(findings), ...((fail > 0 || warn > 0) && { leftOut: { fail, warn } }) }
  },
}
