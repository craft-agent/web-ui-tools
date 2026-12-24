import { cut } from "../../describe"
import { endpointOf } from "../endpoint"
import { MAX_EXCERPT } from "../limits"
import { replyText, type DriverLoadReply } from "../protocol"
import { collapsed } from "./collapse"
import type { FindingOfLoad, LoadChecked, PageCheckSpec } from "./spec"
import { pageFailed } from "./status"

const CHECK = "errors"
/** How the browser's own console line about a request that failed begins. */
const REQUEST_LINE = "Failed to load resource"
/** The URLs the `requests` check lists, which the browser's own console line may name again. */
function listedUrls({ load, reply }: LoadChecked): Set<string> {
  const urls = new Set(
    [...reply.http_failures, ...reply.failed_requests, ...reply.went_on_statuses].map(({ url }) => url),
  )
  if (pageFailed(reply)) {
    // The reply cuts a URL to its own budget, which the load's URL may be longer than.
    for (const url of [load.page.url, replyText(load.page.url), reply.final_url]) {
      if (url !== null) urls.add(url)
    }
  }
  return urls
}

/** Whether a console entry is the browser's own line about a request the report lists, as a failure or among the blocked. */
function isListedRequestLine(
  entry: DriverLoadReply["console"][number],
  listed: ReadonlySet<string>,
  blocked: DriverLoadReply["blocked"],
): boolean {
  if (!entry.text.startsWith(REQUEST_LINE) || entry.url === null) return false
  if (listed.has(entry.url)) return true
  const endpoint = endpointOf(entry.url)
  return endpoint !== undefined && blocked.some(({ host, port }) => host === endpoint.host && port === endpoint.port)
}

function findingOf(rule: string, excerpt: string): FindingOfLoad {
  return { check: CHECK, rule, severity: "fail", excerpt: cut(excerpt, MAX_EXCERPT) }
}

/** Uncaught errors of the page and its console errors, without the browser's own line about a request another check lists. */
export const errorsCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: false,
  run(input) {
    const { reply, ignoreConsole } = input
    const listed = listedUrls(input)
    const consoleErrors = reply.console.filter(
      (entry) =>
        !ignoreConsole.some((text) => entry.text.includes(text)) && !isListedRequestLine(entry, listed, reply.blocked),
    )
    const left = (reply.cut.page_errors ?? 0) + (reply.cut.console ?? 0)
    return {
      ran: true,
      findings: collapsed([
        ...reply.page_errors.map((text) => findingOf("page_error", text)),
        ...consoleErrors.map(({ text }) => findingOf("console_error", text)),
      ]),
      ...(left > 0 && { leftOut: { fail: left } }),
    }
  },
}
