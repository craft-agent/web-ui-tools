import { shortRevision } from "./measure-corpora.mjs"
import { PLACES } from "./measure-overflow-causes.mjs"
import { DOES, OUTCOME, RELATIONS, RULE, SHRUNK, doesOf, reportedBy, reportedOn } from "./measure-overflow-judge.mjs"
import { SHOW_MOVES, listSections } from "./measure-overflow-lists.mjs"
import { CLASS, TAG } from "./measure-overflow-oracle.mjs"
import { share, table } from "./measure-shared.mjs"

/** What the report calls the written cases in its header and its tables. */
const CASES_NAME = "written cases"
/** What a row of a table that holds a kind of page's loads calls all of them. */
const ALL = "all"
/** What a row of the table of causes calls a cause's loads at both places. */
const BOTH = "both"
/** The heads of the columns of the table of the check against what the page does. */
const CHECK_HEADERS = [
  ...["Kind", "Viewport", "Loads", "Not run", "Cut off and reported", "Cut off and not reported", "Compared"],
  ...["Found", "Missed", "Reported with no fault", "Clean"],
]
/** The heads of the columns of the tables of which rule the check reported. */
const RULE_HEADERS = [
  ...["The page", "Viewport tag", "Loads", "No finding", `\`${RULE.overflow}\` alone`],
  ...[`\`${RULE.layout}\` alone`, "Both"],
]
/** The heads of the columns of the table of added causes. */
const CAUSE_HEADERS = [
  ...["Cause", "Place", "Loads", "No place", "Not run", "Scrolls", "Shown shrunk (and does not scroll)", "Cut off"],
  ...["Fits", "Found", "Missed", "Reported with no fault", "Clean", "Already reported before"],
]
/** The heads of the columns of the table of what selectors name. */
const SELECTOR_HEADERS = [
  ...["Cause", "Place", "Loads", "The cause", "Around it", "Inside it", "The page", "Something else", "Nothing"],
  "Loads that also name something else",
]
/** The heads of the columns of the table of labels. */
const LABEL_HEADERS = [
  ...["Viewport", "Label", "Loads", "Not run", "Oracle: fits", "Oracle: scrolls", "Oracle: cut off"],
  ...["Oracle: shown shrunk", `Check: ${RULE.overflow}`, `Check: ${RULE.layout}`, "Check: neither"],
]
/** What a section says when it has nothing to count. */
const NONE = "None."
/** The outcomes that make a load count as compared. */
const COMPARED = [OUTCOME.found, OUTCOME.missed, OUTCOME.reported, OUTCOME.clean]
/** The outcomes of a load that was not compared with anything: it did not run, or its cause has no place. */
const NOT_COMPARED = [OUTCOME.notRun, OUTCOME.notPlaced]
/** The viewport labels of the written cases and the labels each takes. */
const LABELS = {
  desktop: [CLASS.fits, CLASS.scrolls, CLASS.cut],
  phone: [CLASS.fits, CLASS.scrolls, CLASS.cut, SHRUNK],
}
/** The order of what a page does in the rows of the tables of rules, the first key of their order. */
const DOES_ORDER = Object.values(DOES)
/** The order of the viewport tags in the rows of the tables of rules, the second key of their order. */
const TAG_ORDER = Object.values(TAG)

/** How many of the loads have one of the outcomes. */
const count = (loads, ...outcomes) => loads.filter((one) => outcomes.includes(one.outcome)).length

/** The loads that had nothing added. */
const plainOf = (loads) => loads.filter((one) => one.added === undefined)

/** The row of the table of the check for a group of plain loads of one kind (or all) at one viewport. */
function checkRow(name, viewport, loads) {
  const n = (...outcomes) => count(loads, ...outcomes)
  const cut = loads.filter((one) => one.outcome === OUTCOME.cut)
  const reported = cut.filter((one) => reportedOn(viewport, one.check)).length
  return [
    ...[name, viewport, loads.length, n(OUTCOME.notRun), reported, cut.length - reported],
    ...[n(...COMPARED), n(OUTCOME.found), n(OUTCOME.missed), n(OUTCOME.reported), n(OUTCOME.clean)],
  ]
}

/**
 * The two share lines of a group of loads; none when nothing was compared. The fault is a page that scrolls and, at
 * the touch viewport, also one that is shown shrunk.
 */
function shares(loads, prefix, touch) {
  const [found, missed, reported, clean] = COMPARED.map((outcome) => count(loads, outcome))
  if (found + missed + reported + clean === 0) return []
  const [fault, none] = touch ? ["scroll or are shown shrunk", "fit and are not shown shrunk"] : ["scroll", "fit"]
  return [
    `- ${prefix}: of the loads that ${fault}, the check found ${share(found, found + missed)}`,
    `- ${prefix}: of the loads that ${none}, the check reported ${share(reported, reported + clean)}`,
  ]
}

/** The section on the check against what the page does: plain loads only. */
function checkSection(data) {
  const plain = plainOf(data.loads)
  const at = (viewport, kind) =>
    plain.filter((one) => one.viewport === viewport && (kind === undefined || one.kind === kind))
  const rows = [
    ...data.kinds.flatMap((kind) => data.viewports.map((viewport) => checkRow(kind, viewport, at(viewport, kind)))),
    ...data.viewports.map((viewport) => checkRow(ALL, viewport, at(viewport))),
  ]
  const held = data.viewports.map((viewport) =>
    viewport === data.touch
      ? `- At ${viewport}: either rule against a page that scrolls sideways or is shown shrunk`
      : `- At ${viewport}: \`${RULE.overflow}\` against a page that scrolls sideways`,
  )
  const lines = [
    ...data.viewports.flatMap((viewport) => shares(at(viewport), `${ALL}, ${viewport}`, viewport === data.touch)),
    ...data.kinds.flatMap((kind) =>
      data.viewports.flatMap((viewport) => shares(at(viewport, kind), `${kind}, ${viewport}`, viewport === data.touch)),
    ),
  ]
  return ["## The check against what the page does", "", ...held, "", table(CHECK_HEADERS, rows), "", ...lines].join(
    "\n",
  )
}

/** The table of which rule the check reported, for the loads at the touch viewport that were compared. */
function ruleTable(loads) {
  const own = loads.filter((one) => !NOT_COMPARED.includes(one.outcome))
  const groups = new Map()
  for (const one of own) {
    const key = `${doesOf(one.oracle)}\n${one.oracle.tag.kind}`
    groups.set(key, [...(groups.get(key) ?? []), one])
  }
  const order = (key) => {
    const [does, tag] = key.split("\n")
    const at = TAG_ORDER.indexOf(tag)
    return DOES_ORDER.indexOf(does) * (TAG_ORDER.length + 1) + (at === -1 ? TAG_ORDER.length : at)
  }
  const rows = [...groups.entries()]
    .sort(([one], [other]) => order(one) - order(other) || (one < other ? -1 : one > other ? 1 : 0))
    .map(([key, group]) => {
      const [does, tag] = key.split("\n")
      const of = (overflow, layout) =>
        group.filter(
          (one) => reportedBy(one.check, RULE.overflow) === overflow && reportedBy(one.check, RULE.layout) === layout,
        ).length
      return [does, tag, group.length, of(false, false), of(true, false), of(false, true), of(true, true)]
    })
  return rows.length > 0 ? table(RULE_HEADERS, rows) : NONE
}

/** The section on which rule the check names at the touch viewport, for the plain loads and for the added causes. */
function ruleSection(data) {
  const touch = data.loads.filter((one) => one.viewport === data.touch)
  return [
    "## Which rule, at the touch viewport",
    "",
    "### Plain loads",
    "",
    ruleTable(plainOf(touch)),
    "",
    "### Loads with an added cause",
    "",
    ruleTable(touch.filter((one) => one.added !== undefined)),
  ].join("\n")
}

/** The row of the table of causes for the loads of one cause at one place, or at both. */
function causeRow(cause, place, loads) {
  const n = (...outcomes) => count(loads, ...outcomes)
  const compared = loads.filter((one) => !NOT_COMPARED.includes(one.outcome))
  const does = (...names) => compared.filter((one) => names.includes(doesOf(one.oracle))).length
  return [
    ...[cause, place, loads.length, n(OUTCOME.notPlaced), n(OUTCOME.notRun)],
    ...[does(DOES.scrolls, DOES.shrunkAndScrolls), does(DOES.shrunk), does(DOES.cut), does(DOES.fits)],
    ...[n(OUTCOME.found), n(OUTCOME.missed), n(OUTCOME.reported), n(OUTCOME.clean)],
    loads.filter((one) => one.already > 0).length,
  ]
}

/** The section on the loads with an added cause: a row for each cause at each place and at both, and share lines. */
function causeSection(data) {
  const added = data.loads.filter((one) => one.added !== undefined)
  if (added.length === 0) return ["## By kind of added cause", "", NONE].join("\n")
  const ofCause = (cause) => added.filter((one) => one.added.cause === cause)
  const rows = data.causes.flatMap((cause) => [
    ...PLACES.map((at) =>
      causeRow(
        cause,
        at,
        ofCause(cause).filter((one) => one.added.at === at),
      ),
    ),
    causeRow(cause, BOTH, ofCause(cause)),
  ])
  const lines = data.causes.flatMap((cause) => shares(ofCause(cause), `\`${cause}\``, true))
  return ["## By kind of added cause", "", table(CAUSE_HEADERS, rows), "", ...lines].join("\n")
}

/** The row of the table of selectors for the found loads of a group whose cause is known. */
function selectorRow(cause, place, loads) {
  const own = loads.filter((one) => one.outcome === OUTCOME.found && one.selector !== null).map((one) => one.selector)
  const n = (relation) => own.filter((one) => one.best === relation).length
  return [cause, place, own.length, ...RELATIONS.map(n), own.filter((one) => one.other > 0).length]
}

/** The section on what the selectors of the findings name: a row for each added cause at each place, and the written cases. */
function selectorSection(data) {
  const cases = data.loads.filter((one) => one.kind === "cases" && one.added === undefined)
  const added = data.loads.filter((one) => one.added !== undefined)
  const rows = [
    ...(data.kinds.includes("cases") ? [selectorRow(CASES_NAME, "", cases)] : []),
    ...data.causes.flatMap((cause) =>
      PLACES.map((at) =>
        selectorRow(
          cause,
          at,
          added.filter((one) => one.added.cause === cause && one.added.at === at),
        ),
      ),
    ),
  ]
  return ["## What the selector names", "", rows.length > 0 ? table(SELECTOR_HEADERS, rows) : NONE].join("\n")
}

/** The section on the written cases: a row for each viewport and label, and how often the labels and the oracle agree. */
function labelSection(data) {
  const cases = data.loads.filter((one) => one.label !== undefined)
  const rows = Object.entries(LABELS).flatMap(([viewport, labels]) =>
    labels.map((label) => {
      const group = cases.filter((one) => one.label.viewport === viewport && one.label.says === label)
      const ranOracle = group.filter((one) => one.oracle.ran)
      const ranCheck = group.filter((one) => one.check.ran)
      const said = (name) => ranOracle.filter((one) => one.label.oracle === name).length
      const reported = (rule) => ranCheck.filter((one) => reportedBy(one.check, rule)).length
      return [
        ...[viewport, label, group.length, group.filter((one) => !one.oracle.ran || !one.check.ran).length],
        ...[said(CLASS.fits), said(CLASS.scrolls), said(CLASS.cut), said(SHRUNK)],
        ...[
          reported(RULE.overflow),
          reported(RULE.layout),
          ranCheck.filter((one) => one.check.findings.length === 0).length,
        ],
      ]
    }),
  )
  const decided = cases.filter((one) => one.oracle.ran)
  const agree = decided.filter((one) => one.label.agrees).length
  return [
    "## The written cases against their labels",
    "",
    table(LABEL_HEADERS, rows),
    "",
    "- A load can be reported under both rules: Check columns count the loads the check ran on, Oracle columns the loads the oracle ran on",
    `- The labels and the oracle agree on ${share(agree, decided.length)} of the loads of the written cases the oracle ran on`,
  ].join("\n")
}

/** The header: what was measured, with which engine, how, and what the oracle's words mean. */
function headerOf(data) {
  const pages = data.kinds.map((kind) =>
    kind === "cases" ? CASES_NAME : `${kind} ${shortRevision({ revision: data.corpora[kind] })}`,
  )
  const added = data.loads.filter((one) => one.added !== undefined)
  const real = new Set(added.map((one) => `${one.kind} ${one.page}`)).size
  const causes =
    added.length === 0
      ? "- Causes: none added"
      : `- Causes: ${real} real pages that fit at ${data.touch} got each of ${data.causes.length} causes at both places, ${added.length} loads, the check and the oracle both loading the page with the cause in it`
  return [
    "# The overflow check against what scrolling shows",
    "",
    `- Engine: Chromium ${data.engine.browser}`,
    `- Pages: ${pages.join(", ")}`,
    `- Each page loaded at ${data.viewports.join(" and at ")} in the ${data.scheme} scheme, reduced motion asked for, requests to other hosts stopped`,
    "- A page scrolls when an input of the browser moves it sideways: in a window the arrow keys, then a wheel at three heights of the view; at a touch viewport a swipe at three heights; the position of the visual viewport is what is read",
    "- A page is cut off when no such input moves it and a script that scrolls it does: content lies past the edge, out of a person's reach",
    "- A page is shown shrunk when, at a touch viewport, the browser shows it at a scale under 1",
    "- At a touch viewport a page that scrolls and a page that is shown shrunk both count as a fault: without `initial-scale=1` the browser zooms a page out until its content fits, so an overflow shows as a page shown shrunk",
    causes,
    ...(SHOW_MOVES
      ? []
      : [
          "- How far an input moved a page differs a little from run to run, so it is not in this report; it is in the file `--out` writes",
        ]),
  ].join("\n")
}

/**
 * The whole report from `data`: the `engine`, the `corpora` (the full revision of each corpus measured), the `kinds`
 * measured, the `viewports` (the touch one is `touch`), the `scheme`, the `causes` added (names) and the `loads`
 * (see `loadRecord`).
 */
export function reportText(data) {
  return [
    headerOf(data),
    checkSection(data),
    ruleSection(data),
    causeSection(data),
    selectorSection(data),
    ...(data.kinds.includes("cases") ? [labelSection(data)] : []),
    ...listSections(data.loads),
  ].join("\n\n")
}
