import type { DriverLoad, DriverLoadReply } from "../core/page/protocol"
import type { Emission, PageScript } from "./library.testing"
import type { LoadEnv } from "./load"
import { DID_NOT_LOAD, OWN_LOAD, WENT_ON, loadEmittingLater, step } from "./navigation.testing"

/** How long after it was asked for a navigation ends, well within the page's time. */
export const ENDS_IN_MS = 20
/** Timers are in whole milliseconds, so one may be over a little early on a finer clock. */
export const MARGIN_MS = 5

export const twoSteps: DriverLoad["steps"] = [step, step]
export const navigated: Partial<DriverLoadReply> = { outcome: "navigated", detail: WENT_ON, steps: [] }
export const didNotLoad: Partial<DriverLoadReply> = { outcome: "load_failed", detail: DID_NOT_LOAD, steps: [] }
export const result = (value: number) => ({ ok: true, kind: "evaluate", value }) as const

/**
 * Runs a load of two steps whose page starts the navigation as the evaluation `call` starts, and ends it `rest`
 * `endsInMs` later; the steps give 7 and 8.
 */
export async function loadGoingOnAt(
  call: number,
  begun: Emission,
  rest: Emission[],
  env: Partial<LoadEnv> = {},
  endsInMs: number = ENDS_IN_MS,
) {
  let evaluations = 0
  let began = 0
  const reply = await loadEmittingLater(
    (emitIn) => ({
      events: OWN_LOAD,
      evaluating: (at) => (at === call ? [begun] : []),
      evaluate: (_expression, at) => {
        evaluations += 1
        if (at === call) {
          began = performance.now()
          if (rest.length > 0) void emitIn(endsInMs, rest)
        }
        return 7 + at
      },
    }),
    { steps: twoSteps },
    env,
  )
  return { reply, evaluations, elapsed: performance.now() - began }
}

/**
 * Runs a load whose page emits `later` a little after it is first asked whether it is quiet, which is once `afterLoad`
 * has been emitted, and then does `asItEnds` before the loader hears of them; every evaluation gives 7. `elapsed` is
 * counted from that question.
 */
export async function loadEndingLater(
  script: PageScript,
  later: Emission[],
  overrides: Partial<DriverLoad> = {},
  env: Partial<LoadEnv> = {},
  asItEnds: () => void = () => {},
) {
  let evaluations = 0
  let asked = 0
  const reply = await loadEmittingLater(
    (emitIn) => ({
      ...script,
      idle: (wait) => {
        if (wait === 0) {
          asked = performance.now()
          void emitIn(ENDS_IN_MS, later).then(asItEnds)
        }
        return true
      },
      evaluate: () => {
        evaluations += 1
        return 7
      },
    }),
    overrides,
    env,
  )
  return { reply, evaluations, elapsed: performance.now() - asked }
}
