import { z } from "zod"
import { cut } from "../../describe"
import { MAX_EXCERPT } from "../limits"
import type { DriverStepResult } from "../protocol"
import type { CheckOutcome } from "./spec"

/** The longest text a script's schema reads, in UTF-16 units. */
const MAX_TEXT_UNITS = 4_096
/** The largest whole number a script's schema reads. */
const MAX_WHOLE = 10_000_000

/** A string a check reads from an evaluated value. */
export const stepText = z.string().max(MAX_TEXT_UNITS)
/** A whole number a check reads from an evaluated value. */
export const stepWhole = z.int().min(0).max(MAX_WHOLE)

/** What a check reads of a step: its value, or why the check did not run. */
type Read<T extends z.ZodType> = { value: z.output<T> } | Extract<CheckOutcome, { ran: false }>

/** The value a step result gives, as the check reads it; `valueOf` gives the candidate of a step that went well. */
function readBy<T extends z.ZodType>(
  step: DriverStepResult | undefined,
  schema: T,
  valueOf: (step: Extract<DriverStepResult, { ok: true }>) => unknown,
): Read<T> {
  if (step?.ok) {
    const parsed = schema.safeParse(valueOf(step))
    if (parsed.success) return { value: parsed.data }
  }
  const detail = step?.ok === false ? cut(step.error, MAX_EXCERPT) : "The page gave what the check does not read."
  return { ran: false, notRun: { reason: "check_failed", detail } }
}

/** The value of an evaluate step as the check reads it, or why the check did not run. */
export function readValue<T extends z.ZodType>(step: DriverStepResult | undefined, schema: T): Read<T> {
  return readBy(step, schema, (done) => (done.kind === "evaluate" ? done.value : undefined))
}

/** The last value of a tab step as the check reads it, or why the check did not run. */
export function readLastValue<T extends z.ZodType>(step: DriverStepResult | undefined, schema: T): Read<T> {
  return readBy(step, schema, (done) => (done.kind === "tab" ? done.values.at(-1) : undefined))
}
