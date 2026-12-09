import type { PlannedLoad } from "../plan"
import type { DriverLoadReply } from "../protocol"
import type { Finding, PageCheck, Severity } from "../schemas"

/** A finding as a check gives it: the load it was found in is the caller's to add. */
export type FindingOfLoad = Omit<Finding, "page" | "viewport" | "color_scheme">

/** What a check is given of one load. */
export type LoadChecked = {
  load: PlannedLoad
  reply: DriverLoadReply
  /** The `ignore_console` texts of the call. */
  ignoreConsole: readonly string[]
}

/** What a check found in one load. */
export type CheckOutcome = {
  findings: FindingOfLoad[]
  /** How many findings the driver's own bounds dropped, by severity; they count in the report though they are not listed. */
  leftOut?: Partial<Record<Severity, number>>
}

/** One check of `check`: a module and an entry in the list of checks. */
export type PageCheckSpec = {
  name: PageCheck
  /** Whether the check reads the ready page; one that does not still runs on a load that did not get ready. */
  needsReadyPage: boolean
  run(input: LoadChecked): CheckOutcome
}
