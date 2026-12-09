import { z } from "zod"
import { cut } from "../../describe"
import { MAX_EXCERPT } from "../limits"
import type { DriverStep } from "../protocol"
import { SELECTOR_OF, TAG_OF, WALK } from "./scripts"
import type { FindingOfLoad, PageCheckSpec } from "./spec"
import { readValue, stepText, stepWhole } from "./value"

const CHECK = "overflow"
/** The pixel difference a finding tolerates. */
const TOLERANCE = 1
/** How many elements the step names before counting the rest. */
const MAX_OFFENDERS = 10

const overflowValue = z.strictObject({
  layoutWidth: stepWhole,
  contentWidth: stepWhole,
  offenders: z.array(z.strictObject({ selector: stepText, markup: stepText })).max(MAX_OFFENDERS),
  more: stepWhole,
})

/** The step measures scrollable width and names the outermost elements that extend past the layout edge. */
const overflowStep: DriverStep = {
  kind: "evaluate",
  arg: { tolerance: TOLERANCE, max: MAX_OFFENDERS },
  script: `({ tolerance, max }) => {
    ${WALK}
    ${SELECTOR_OF}
    ${TAG_OF}
    const root = document.documentElement
    const scroller = document.scrollingElement || root
    const layoutWidth = scroller.clientWidth
    const contentWidth = scroller.scrollWidth
    const offenders = []
    let more = 0
    if (contentWidth > layoutWidth + tolerance) {
      const body = document.body
      const rtl = getComputedStyle(root).direction === "rtl" || (body && getComputedStyle(body).direction === "rtl")
      const x = window.scrollX
      walk(body, (element) => {
        const style = getComputedStyle(element)
        const hasBox = element.getClientRects().length > 0
        if ((!hasBox && style.display === "none") || style.position === "fixed") return false
        if (!hasBox && style.display === "contents") return
        if (hasBox) {
          const rect = element.getBoundingClientRect()
          if (rect.width > 0 && rect.height > 0 &&
              (rtl ? rect.left + x < -tolerance : rect.right + x > layoutWidth + tolerance)) {
            if (offenders.length < max) offenders.push({ selector: selectorOf(element), markup: tagOf(element) })
            else more += 1
            return false
          }
        }
        if (style.overflowX !== "visible") return false
      })
    }
    return { layoutWidth, contentWidth, offenders, more }
  }`,
}

function findingOf(rule: string, excerpt: string, selector?: string): FindingOfLoad {
  return {
    check: CHECK,
    rule,
    severity: "fail",
    excerpt: cut(excerpt, MAX_EXCERPT),
    ...(selector !== undefined && { selector: cut(selector, MAX_EXCERPT) }),
  }
}

/** Content wider than the layout, and a layout wider than a touch viewport. */
export const overflowCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: true,
  steps: () => [overflowStep],
  run({ load, steps }) {
    const read = readValue(steps[0], overflowValue)
    if (!("value" in read)) return read
    const { layoutWidth, contentWidth, offenders, more } = read.value
    const findings: FindingOfLoad[] = []
    const overflows = contentWidth > layoutWidth + TOLERANCE
    if (overflows) {
      if (offenders.length > 0) {
        for (const { selector, markup } of offenders) findings.push(findingOf("horizontal_overflow", markup, selector))
      } else {
        findings.push(
          findingOf(
            "horizontal_overflow",
            `Content ${contentWidth} pixels wide in a layout ${layoutWidth} pixels wide.`,
          ),
        )
      }
    }
    const { width, touch } = load.viewport
    if (touch && layoutWidth > width + TOLERANCE) {
      findings.push(
        findingOf(
          "layout_wider_than_viewport",
          `Laid out ${layoutWidth} pixels wide in a viewport ${width} pixels wide.`,
        ),
      )
    }
    return { ran: true, findings, ...(overflows && more > 0 && { leftOut: { fail: more } }) }
  },
}
