import { ERROR_STATUS, type DriverLoadReply } from "../protocol"

/** Whether the page's own document answered with an HTTP error. */
export function answeredWithError(reply: DriverLoadReply): boolean {
  return reply.status !== null && reply.status >= ERROR_STATUS
}

/**
 * The documents of the page that answered with an HTTP error, each with its address: the one the load asked for,
 * then those the page went on to by itself. `asked` stands for the load's address when the reply has none.
 */
export function errorAnswers(reply: DriverLoadReply, asked: string): DriverLoadReply["went_on_statuses"] {
  const own = answeredWithError(reply) ? [{ url: reply.final_url ?? asked, status: reply.status! }] : []
  return [...own, ...reply.went_on_statuses]
}

/** Whether the page itself failed: it did not get ready, or it answered with an HTTP error. */
export function pageFailed(reply: DriverLoadReply): boolean {
  return reply.outcome === "load_failed" || answeredWithError(reply)
}
