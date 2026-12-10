import { CALL_BUDGET_MS } from "../../page/load"

/** The time the call's budget is measured with, in milliseconds; only a test changes it. */
export const budget = { now: (): number => Date.now() }

/** The milliseconds a call that began at `started` has left of its {@link CALL_BUDGET_MS}; 0 or less when it has none. */
export function timeLeft(started: number): number {
  return CALL_BUDGET_MS - (budget.now() - started)
}
