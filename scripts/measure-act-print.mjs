import { FAILED, differs } from "./measure-act-cases.mjs"
import { shortRevision } from "./measure-corpora.mjs"
import { share, table } from "./measure-shared.mjs"

/** The sides of a record that the tables count, and what the report calls them. */
const SIDES = { check: "The check", plain: "axe-core run plainly" }
/** The heads of the columns of a table. */
const HEADERS = [
  ...["ACT rule", "Name", "Status", "axe-core rules"],
  ...["Expect failed", "Found", "Undecided", "Missed", "Not run"],
  ...["Expect none", "Clean", "Undecided", "Reported", "Not run"],
]

/** A count with its noun, in the singular for one. */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`
/** Whether a record's ACT rule is an approved one. */
const isApproved = (data, record) => data.covered.find((rule) => rule.act === record.act)?.approved === true

/** How many records of one side have each outcome, for those that expect `failed` and for those that expect none. */
function countsOf(records, side) {
  const failed = records.filter((record) => record.expected === FAILED)
  const none = records.filter((record) => record.expected !== FAILED)
  const n = (group, outcome) => group.filter((record) => record[side].outcome === outcome).length
  return {
    failed: failed.length,
    found: n(failed, "found"),
    failedUndecided: n(failed, "undecided"),
    missed: n(failed, "missed"),
    failedNotRun: n(failed, "not_run"),
    none: none.length,
    clean: n(none, "clean"),
    noneUndecided: n(none, "undecided"),
    reported: n(none, "reported"),
    noneNotRun: n(none, "not_run"),
  }
}

/** The ten counted cells of a row. */
const cellsOf = (counts) => Object.values(counts)

/** The table of one side: a row for each covered rule, then the sums for approved rules, proposed ones and all. */
export function sideTable(data, side) {
  const rows = data.covered.map((rule) => [
    rule.act,
    rule.name,
    rule.approved ? "approved" : "proposed",
    rule.rules.join(", "),
    ...cellsOf(
      countsOf(
        data.records.filter((record) => record.act === rule.act),
        side,
      ),
    ),
  ])
  const sum = (label, records) => [label, "", "", "", ...cellsOf(countsOf(records, side))]
  const approved = data.records.filter((record) => isApproved(data, record))
  const proposed = data.records.filter((record) => !isApproved(data, record))
  return table(HEADERS, [
    ...rows,
    sum("approved rules", approved),
    sum("proposed rules", proposed),
    sum("all", data.records),
  ])
}

/** The four lines under a table: how many of the test cases that ran each side got right, for approved and all rules. */
export function sideLines(data, side) {
  const groups = [
    ["Approved rules", data.records.filter((record) => isApproved(data, record))],
    ["All rules", data.records],
  ]
  return groups.flatMap(([label, records]) => {
    const c = countsOf(records, side)
    const ranFailed = c.failed - c.failedNotRun
    const ranNone = c.none - c.noneNotRun
    return [
      `- ${label}, test cases that expect \`failed\` and ran: found ${share(c.found, ranFailed)}; found or undecided ${share(c.found + c.failedUndecided, ranFailed)}`,
      `- ${label}, test cases that expect none and ran: reported ${share(c.reported, ranNone)}`,
    ]
  })
}

/** The marks after a line: the refresh a page asks for, other hosts it asked for, the plain run's leaving, frames. */
export function marksOf(record) {
  const marks = [
    ...(record.refresh ? ["refresh"] : []),
    ...(record.outside.length > 0 ? [`outside: ${record.outside.join(", ")}`] : []),
    ...(record.plain.left ? ["left"] : []),
    ...(record.check.frames ? ["frames"] : []),
  ]
  return marks.length > 0 ? ` [${marks.join(", ")}]` : ""
}

/** How an answer reads in a list: what it did not do, or its outcome and the rules it rests on. */
function describe(answer) {
  if (answer.outcome === "not_run") return "did not run"
  const rest =
    answer.outcome === "undecided"
      ? answer.undecided
      : ["found", "reported"].includes(answer.outcome)
        ? answer.reported
        : []
  return rest.length > 0 ? `${answer.outcome} (${rest.join(", ")})` : answer.outcome
}

/** What a side tells of a record that did not run: why, else its outcome. */
const whyOrOutcome = (answer) => answer.why ?? answer.outcome

/** One line of a list of test cases. */
const lineOf = (record, text) =>
  `- \`${record.act}\` ${record.title} expects ${record.expected}: ${text}${marksOf(record)} — ${record.path}`

/** A heading, its count and its lines, or `None.` when there are no lines. */
export function section(heading, lines) {
  return [`## ${heading} (${lines.length})`, "", lines.length > 0 ? lines.join("\n") : "None."].join("\n")
}

/** The lines of what the rules of axe-core leave out of the check. */
export function notCoveredLines({ notRun, unmapped, gone }) {
  const cases = (list) => list.reduce((sum, rule) => sum + rule.cases, 0)
  const counted = (list) => `${plural(list.length, "rule")}, ${plural(cases(list), "test case")}`
  const names = (list, extra) =>
    list.length > 0 ? list.map((rule) => `\`${rule.act}\` ${rule.name}${extra(rule)}`).join("; ") : "none"
  const named = (rule) => ` (${rule.rules.map(({ id, why }) => `${id}, ${why}`).join(" and ")})`
  return [
    `- Named only by rules the check does not run (${counted(notRun)}): ${names(notRun, named)}`,
    `- Named by no rule of axe-core (${counted(unmapped)}): ${names(unmapped, () => "")}`,
    `- Named by axe-core and gone from the corpus: ${gone.length > 0 ? gone.map((act) => `\`${act}\``).join(", ") : "none"}`,
  ]
}

/** The three lists of test cases: where the check disagrees with ACT, what did not run, where the two sides differ. */
export function caseSections(records) {
  const disagrees = records.filter((record) => ["missed", "reported"].includes(record.check.outcome))
  const notRun = records.filter((record) => record.check.outcome === "not_run" || record.plain.outcome === "not_run")
  return [
    section(
      "Where the check disagrees with ACT",
      disagrees.map((record) =>
        lineOf(record, `${record.check.outcome}; axe-core run plainly: ${record.plain.outcome}`),
      ),
    ),
    section(
      "Not run",
      notRun.map((record) =>
        lineOf(record, `the check: ${whyOrOutcome(record.check)}; axe-core run plainly: ${whyOrOutcome(record.plain)}`),
      ),
    ),
    section(
      "Where the check and axe-core run plainly differ",
      records
        .filter((record) => differs(record.check, record.plain))
        .map((record) =>
          lineOf(record, `the check ${describe(record.check)}; axe-core run plainly ${describe(record.plain)}`),
        ),
    ),
  ]
}

/** A side's heading, its table and its four lines. */
const sideSection = (data, side) =>
  [`## ${SIDES[side]}`, "", sideTable(data, side), "", ...sideLines(data, side)].join("\n")

/** The line that tells how many rules ran under the check's tags and which that have a tag do not. */
export function rulesLine({ ran, tagged_not_run: left }) {
  const first = `- Rules: ${ran} ran under the check's tags`
  if (left.length === 0) return first
  const names = left.map(({ id, why }) => `${id} (${why})`).join(", ")
  return `${first}; ${left.length} more have one of the tags and do not run: ${names}`
}

/** The line that counts the test cases that carry each mark. */
export function marksLine(records) {
  const n = (test) => records.filter(test).length
  const outside = n((record) => record.outside.length > 0)
  return `- Marks: ${outside} asked for another host, ${n((record) => record.refresh)} hold a refresh, ${n((record) => record.plain.left)} left for another address during the plain run, ${n((record) => record.check.frames)} had frames the check did not look into`
}

/** The whole report: the header, a table and four lines for each side, what is not covered and the three lists. */
export function reportText(data) {
  const approved = data.covered.filter((rule) => rule.approved).length
  const proposed = data.covered.length - approved
  const header = [
    "# The accessibility check against the ACT test cases",
    "",
    `- Corpus: w3c/wcag-act-rules at ${shortRevision(data.corpus)}, ${data.corpus.cases} test cases of ${data.corpus.rules} rules`,
    `- Engine: axe-core ${data.engine.rules}, Chromium ${data.engine.browser}`,
    rulesLine(data.engine),
    `- Each test case loaded once at ${data.viewport} in the ${data.scheme} scheme, requests to other hosts stopped`,
    `- Measured: ${data.records.length} test cases of ${data.covered.length} ACT rules (${approved} approved, ${proposed} proposed)`,
    marksLine(data.records),
  ]
  return [
    header.join("\n"),
    ...Object.keys(SIDES).map((side) => sideSection(data, side)),
    ["## Not covered", "", ...notCoveredLines(data.notCovered)].join("\n"),
    ...caseSections(data.records),
  ].join("\n\n")
}
