import type { PlannedLoad } from "../plan"
import type { DriverLoadReply, DriverStep, DriverStepResult } from "../protocol"
import type { Finding, NotRunReason, PageCheck, Severity } from "../schemas"

/** A finding as a check gives it: the load it was found in is the caller's to add. */
export type FindingOfLoad = Omit<Finding, "page" | "viewport" | "color_scheme">

/** What a check is given of one load. */
export type LoadChecked = {
  load: PlannedLoad
  reply: DriverLoadReply
  /** The `ignore_console` texts of the call. */
  ignoreConsole: readonly string[]
  /** What the check's own steps gave, in the order it asked for them; empty for a check that asks for none. */
  steps: readonly DriverStepResult[]
}

/** Why a check, or a rule of it, did not run on a load. */
export type CheckNotRun = {
  reason: NotRunReason
  /** The rule the entry concerns, when it concerns one. */
  rule?: string
  detail?: string
}

/** What a check found in one load, or why it did not run. */
export type CheckOutcome =
  | {
      ran: true
      findings: FindingOfLoad[]
      /** How many findings count in the report but are not listed, by severity. */
      leftOut?: Partial<Record<Severity, number>>
      /** What a check that ran could not do. */
      notRun?: readonly CheckNotRun[]
    }
  | { ran: false; notRun: CheckNotRun }

/** One check of `check`: a module and an entry in the list of checks. */
export type PageCheckSpec = {
  name: PageCheck
  /**
   * Whether the check reads the ready page; one that does not still runs on a load that did not get ready, and on one
   * whose page went outside the allowed hosts.
   */
  needsReadyPage: boolean
  /** The steps a check asks the loader to run in the ready page, in order. A check that reads only the reply omits this. */
  steps?(load: PlannedLoad): readonly DriverStep[]
  run(input: LoadChecked): CheckOutcome
}
