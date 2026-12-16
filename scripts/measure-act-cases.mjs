/** The tags of the rules the check runs: a copy of the list in the check's source, which a plain script cannot import. */
export const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
/** The viewport of every load, as the check's call names it. */
export const VIEWPORT = "1440x900"
/** The colour scheme of every load. */
export const SCHEME = "light"

/** The check whose findings are read. */
const ACCESSIBILITY = "accessibility"
/** The reason of a `not_run` entry that stands for a rule the check could not decide. */
const UNDECIDED = "undecided"
/** The reason of a `not_run` entry that says frames were left out; it does not stop the check from running. */
const FRAMES_NOT_CHECKED = "frames_not_checked"
/** The expected outcome of a test case that a conforming checker reports. */
export const FAILED = "failed"
/** A `<meta>` element whose `http-equiv` is `refresh`, quoted either way or not at all. */
const REFRESH = /<meta\b[^>]*?(?<![\w-])http-equiv\s*=\s*(?:"refresh"|'refresh'|refresh(?=[\s/>]))/i

/** The order of two texts by their code units, which is the same on every machine. */
const byText = (one, other) => (one < other ? -1 : one > other ? 1 : 0)
/** The values of a list, each once, in that order. */
const sortedUnique = (list) => [...new Set(list)].sort(byText)

/** Why a rule that has one of the check's tags may still not run: the tag that leaves it out of a run by tag. */
const LEFT_OUT_TAGS = ["deprecated", "experimental"]
/** Why a rule does not run when no tag says so. */
const OTHER_TAGS = "other tags"

/** Why a rule of axe-core does not run under the check's tags: its tag of `deprecated` or `experimental`, else `other tags`. */
const whyNotRun = (rule) => LEFT_OUT_TAGS.find((tag) => (rule.tags ?? []).includes(tag)) ?? OTHER_TAGS

/**
 * Sorts the ACT rules of a corpus by what the rules of axe-core say of them, from `rules` (each with `ruleId`, `tags`
 * and maybe `actIds`) and `ran`, the ids of the rules that run under the check's tags (an array or a `Set`).
 * `covered`: a rule that runs names it. `notRun`: only rules the check does not run name it, each with why it does not
 * run. `unmapped`: no rule names it. `gone`: ids that rules name and the corpus has no test case for. `tagged`: the
 * rules that have one of the tags and do not run, with why.
 */
export function coverageOf(testcases, rules, ran) {
  const ranIds = new Set(ran)
  const why = new Map(rules.map((rule) => [rule.ruleId, whyNotRun(rule)]))
  const named = new Map()
  for (const rule of rules) {
    const scope = ranIds.has(rule.ruleId) ? "inside" : "outside"
    for (const act of rule.actIds ?? []) {
      const entry = named.get(act) ?? named.set(act, { inside: new Set(), outside: new Set() }).get(act)
      entry[scope].add(rule.ruleId)
    }
  }
  const groups = new Map()
  for (const testcase of testcases) {
    const { ruleId, ruleName } = testcase
    const group =
      groups.get(ruleId) ?? groups.set(ruleId, { act: ruleId, name: ruleName, approved: false, cases: [] }).get(ruleId)
    group.cases.push(testcase)
    if (testcase.approved === true) group.approved = true
  }
  const coverage = { covered: [], notRun: [], unmapped: [], gone: [], tagged: [] }
  const withWhy = (ids) => sortedUnique(ids).map((id) => ({ id, why: why.get(id) }))
  for (const { act, name, approved, cases } of [...groups.values()].sort((one, other) => byText(one.act, other.act))) {
    const { inside, outside } = named.get(act) ?? { inside: new Set(), outside: new Set() }
    if (inside.size > 0)
      coverage.covered.push({ act, name, approved, rules: sortedUnique(inside), outside: sortedUnique(outside), cases })
    else if (outside.size > 0)
      coverage.notRun.push({ act, name, approved, rules: withWhy(outside), cases: cases.length })
    else coverage.unmapped.push({ act, name, approved, cases: cases.length })
  }
  const tagged = rules.filter((rule) => (rule.tags ?? []).some((tag) => TAGS.includes(tag)) && !ranIds.has(rule.ruleId))
  coverage.tagged = withWhy(tagged.map((rule) => rule.ruleId))
  coverage.gone = [...named.keys()].filter((act) => !groups.has(act)).sort(byText)
  return coverage
}

/** What an answer comes to for a test case: `not_run`, or `found`, `undecided` or `missed`, or `reported`, `undecided` or `clean`. */
export function outcomeOf(expected, answer) {
  if (!answer.ran) return "not_run"
  if (answer.reported.length > 0) return expected === FAILED ? "found" : "reported"
  if (answer.undecided.length > 0) return "undecided"
  return expected === FAILED ? "missed" : "clean"
}

/** Splits rule ids into the mapped ones and the others. */
function splitRules(ids, mapped) {
  const unique = sortedUnique(ids)
  return { kept: unique.filter((id) => mapped.includes(id)), other: unique.filter((id) => !mapped.includes(id)) }
}

/** The text of why an entry stopped the check: its reason, and its detail when it has one. */
export const whyOf = (entry) => (entry.detail ? `${entry.reason}: ${entry.detail}` : entry.reason)

/** The answer of the check for the page `name` of one result, reading only the `mapped` rules. */
export function answerOfReport(result, name, mapped) {
  const mine = (entry) => entry.page === name && (entry.check === undefined || entry.check === ACCESSIBILITY)
  const notRun = (result.not_run ?? []).filter(mine)
  const findings = (result.findings ?? []).filter((entry) => entry.page === name && entry.check === ACCESSIBILITY)
  const { kept: reported, other } = splitRules(
    findings.map((entry) => entry.rule),
    mapped,
  )
  const undecided = splitRules(
    notRun.filter((entry) => entry.reason === UNDECIDED && entry.rule !== undefined).map((entry) => entry.rule),
    mapped,
  ).kept
  const stopped = notRun.find((entry) => entry.reason !== UNDECIDED && entry.reason !== FRAMES_NOT_CHECKED)
  const frames = notRun.some((entry) => entry.reason === FRAMES_NOT_CHECKED)
  return { ran: stopped === undefined, ...(stopped && { why: whyOf(stopped) }), reported, undecided, frames, other }
}

/** The answer of the check for one page from what `checkPages` gave: a call that failed or a result still cut did not run. */
export function answerOfEntry(entry, name, mapped) {
  const empty = { ran: false, reported: [], undecided: [], frames: false, other: [] }
  if (entry?.failed !== undefined) return { ...empty, why: entry.failed }
  if (entry?.result === undefined) return { ...empty, why: "no answer" }
  if (entry.cut) return { ...empty, why: "the result was cut" }
  return answerOfReport(entry.result, name, mapped)
}

/** The answer of axe-core run plainly, from what the run returned, reading only the `mapped` rules. */
export function answerOfPlain(raw, url, mapped) {
  const left = raw.left === true
  const none = { reported: [], undecided: [], left, other: [] }
  if (raw.error !== undefined) return { ran: false, why: raw.error, ...none }
  if (raw.url !== url) return { ran: false, why: `the document was at ${raw.url}`, ...none }
  const { kept: reported, other } = splitRules(raw.violations, mapped)
  return { ran: true, reported, undecided: splitRules(raw.incomplete, mapped).kept, left, other }
}

/** Whether a page's markup holds a `meta` element that asks for a refresh. */
export function asksRefresh(markup) {
  return REFRESH.test(markup)
}

/** Whether two answers differ in whether they ran, in what they reported or in what they could not decide. */
export function differs(one, other) {
  const same = (first, second) => first.join(",") === second.join(",")
  return one.ran !== other.ran || !same(one.reported, other.reported) || !same(one.undecided, other.undecided)
}
