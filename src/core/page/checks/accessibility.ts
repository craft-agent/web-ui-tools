import { z } from "zod"
import { cut } from "../../describe"
import { MAX_EXCERPT } from "../limits"
import type { DriverStep } from "../protocol"
import type { EngineSource } from "../sources"
import { CONTRAST_RULE, CONTRAST_SCRIPT } from "./contrast.script"
import { MAX_ELEMENT_TEXT } from "./scripts"
import type { CheckNotRun, FindingOfLoad, PageCheckSpec } from "./spec"
import { readValue, stepText, stepWhole } from "./value"

const CHECK = "accessibility"
/** The engine's script the step runs. */
const RULES: EngineSource = "rules"
/** The tags of the rules the step runs: WCAG 2.0 and 2.1 at levels A and AA. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
/** How many rules of each kind the step lists before counting the rest. */
const MAX_RULES = 100
/** How long the rules wait, in milliseconds, for a stylesheet or a media file they want to read: a page whose video is on a blocked host would otherwise cost ten seconds a load. */
const PRELOAD_MS = 2_000
/** The shape of a rule's id. */
const RULE_ID = /^[a-z][a-z0-9-]{0,79}$/
/** The impacts the rules give a violation. */
const IMPACTS = ["minor", "moderate", "serious", "critical"] as const
/** The impacts at which a violation fails the page; a lower one, or none, is a warning. */
const FAILING_IMPACTS = new Set<(typeof IMPACTS)[number] | null>(["critical", "serious"])

const ruleId = z.string().regex(RULE_ID)
const violationEntry = z.strictObject({
  id: ruleId,
  impact: z.enum(IMPACTS).nullable(),
  nodes: stepWhole,
  target: stepText,
  html: stepText,
})
const accessibilityValue = z.strictObject({
  violations: z.array(violationEntry).max(MAX_RULES),
  violationsMore: stepWhole,
  incomplete: z.array(z.strictObject({ id: ruleId, nodes: stepWhole })).max(MAX_RULES),
  incompleteMore: stepWhole,
  unsettled: stepWhole,
})

/**
 * Runs the engine's rules in the page. The rules' script defines globals on the page: the step takes `axe`, deletes
 * every global the script added and puts back what the page had under `axe`, all before its first `await`, so nothing
 * of the page sees any of it, and it scrolls the page back to where it was. Before the rules run, it gives the
 * transitions that change what contrast reads a shared deadline to end; the elements still in one then are given
 * as `unsettled`, and the rules' contrast nodes in or under them are left out.
 */
const accessibilityStep: DriverStep = {
  kind: "evaluate",
  source: RULES,
  arg: { tags: [...TAGS], max: MAX_RULES },
  script: `async ({ tags, max }, load) => {
    const known = new Set(Object.getOwnPropertyNames(window))
    const previous = window.axe
    let rules
    try {
      load()
      rules = window.axe
    } finally {
      for (const name of Object.getOwnPropertyNames(window)) {
        if (!known.has(name)) delete window[name]
      }
      if (known.has("axe")) window.axe = previous
    }
    if (!rules || typeof rules.run !== "function") throw new Error("The rules did not load.")
    ${CONTRAST_SCRIPT}
    const x = window.scrollX
    const y = window.scrollY
    let results
    let unsettled
    try {
      unsettled = await settleTransitions()
      results = await rules.run(document, {
        runOnly: { type: "tag", values: tags },
        resultTypes: ["violations", "incomplete"],
        iframes: false,
        elementRef: unsettled.size > 0,
        preload: { assets: ["cssom", "media"], timeout: ${PRELOAD_MS} },
      })
    } finally {
      window.scrollTo({ left: x, top: y, behavior: "instant" })
    }
    const violations = withoutUnsettled(results.violations, unsettled)
    const incomplete = withoutUnsettled(results.incomplete, unsettled)
    const targetOf = (target) =>
      (Array.isArray(target) ? target : [])
        .map((part) => (Array.isArray(part) ? part.join(" >>> ") : String(part)))
        .join(" ")
        .slice(0, ${MAX_ELEMENT_TEXT})
    const kept = (list, describe) => list.slice(0, max).map(describe)
    const more = (list) => Math.max(list.length - max, 0)
    return {
      violations: kept(violations, (rule) => {
        const node = rule.nodes[0]
        return {
          id: rule.id,
          impact: rule.impact ?? null,
          nodes: rule.nodes.length,
          target: node ? targetOf(node.target) : "",
          html: node ? String(node.html).slice(0, ${MAX_ELEMENT_TEXT}) : "",
        }
      }),
      violationsMore: more(violations),
      incomplete: kept(incomplete, (rule) => ({ id: rule.id, nodes: rule.nodes.length })),
      incompleteMore: more(incomplete),
      unsettled: unsettled.size,
    }
  }`,
}

function findingOf({ id, impact, nodes, target, html }: z.output<typeof violationEntry>): FindingOfLoad {
  return {
    check: CHECK,
    rule: id,
    severity: FAILING_IMPACTS.has(impact) ? "fail" : "warn",
    ...(target !== "" && { selector: cut(target, MAX_EXCERPT) }),
    excerpt: cut(html, MAX_EXCERPT),
    ...(nodes >= 2 && { count: nodes }),
  }
}

function elementsOf(count: number): string {
  return count === 1 ? "1 element" : `${count} elements`
}

/** The rules for WCAG 2.0 and 2.1 at levels A and AA, run in the ready page: one finding for each rule a page breaks. */
export const accessibilityCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: true,
  steps: () => [accessibilityStep],
  run({ steps }) {
    const read = readValue(steps[0], accessibilityValue)
    if (!("value" in read)) return read
    const { violations, violationsMore, incomplete, incompleteMore, unsettled } = read.value
    const transition = unsettled > 0 ? `${elementsOf(unsettled)} still in a transition` : undefined
    const notRun: CheckNotRun[] = incomplete.map(({ id, nodes }) => ({
      reason: "undecided",
      rule: id,
      detail:
        id === CONTRAST_RULE && transition
          ? `${elementsOf(nodes)} undecided by the rules; ${transition}`
          : elementsOf(nodes),
    }))
    if (transition && !incomplete.some(({ id }) => id === CONTRAST_RULE)) {
      notRun.push({ reason: "undecided", rule: CONTRAST_RULE, detail: transition })
    }
    if (incompleteMore > 0) {
      notRun.push({ reason: "undecided", detail: `${incompleteMore} more ${incompleteMore === 1 ? "rule" : "rules"}` })
    }
    return {
      ran: true,
      findings: violations.map(findingOf),
      ...(violationsMore > 0 && { leftOut: { fail: violationsMore } }),
      ...(notRun.length > 0 && { notRun }),
    }
  },
}
