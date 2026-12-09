import type { DriverLoadReply } from "../protocol"

/** The status from which a page's own answer is an HTTP error. */
const ERROR_STATUS = 400

/** Whether the page's own document answered with an HTTP error. */
export function answeredWithError(reply: DriverLoadReply): boolean {
  return reply.status !== null && reply.status >= ERROR_STATUS
}

/** Whether the page itself failed: it did not get ready, or it answered with an HTTP error. */
export function pageFailed(reply: DriverLoadReply): boolean {
  return reply.outcome === "load_failed" || answeredWithError(reply)
}
