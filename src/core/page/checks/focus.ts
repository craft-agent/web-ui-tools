import { z } from "zod"
import { cut } from "../../describe"
import { MAX_EXCERPT } from "../limits"
import type { DriverStep } from "../protocol"
import { FOCUS_SCRIPT, MAX_MISSING, MAX_PRESSES, MAX_STOPS } from "./focus.script"
import type { FindingOfLoad, PageCheckSpec } from "./spec"
import { readLastValue, stepText, stepWhole } from "./value"

const CHECK = "focus"

const focusValue = z.strictObject({
  done: z.literal(true),
  end: z.enum(["left", "wrapped", "limit"]),
  stops: z.int().min(0).max(MAX_STOPS),
  missing: z.array(z.strictObject({ selector: stepText, markup: stepText })).max(MAX_MISSING),
  more: stepWhole,
})

/** The step presses Tab up to the walk's limit of presses and reads each stop after the press. */
const focusStep: DriverStep = { kind: "tab", max: MAX_PRESSES, script: FOCUS_SCRIPT }

function findingOf({ selector, markup }: z.output<typeof focusValue>["missing"][number]): FindingOfLoad {
  return {
    check: CHECK,
    rule: "no_focus_indicator",
    severity: "fail",
    selector: cut(selector, MAX_EXCERPT),
    excerpt: cut(markup, MAX_EXCERPT),
  }
}

/** A walk with Tab through the ready page: one finding for each stop that shows no change while it holds focus. */
export const focusCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: true,
  steps: () => [focusStep],
  run({ steps }) {
    const read = readLastValue(steps[0], focusValue)
    if (!("value" in read)) return read
    const { end, stops, missing, more } = read.value
    return {
      ran: true,
      findings: missing.map(findingOf),
      ...(more > 0 && { leftOut: { fail: more } }),
      ...(end === "limit" && {
        notRun: [{ reason: "stop_limit", detail: `The walk ended after ${stops} stops.` }],
      }),
    }
  },
}
