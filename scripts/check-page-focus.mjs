/** The lines of `check-page.mjs` for the focus check. */
import { MANY_STOPS, MAX_STOPS } from "./check-page-fixtures.mjs"
import { DESKTOP, TOUCH, findingsOf, has, only, reportOf } from "./check-page-call.mjs"
import { check } from "./check-shared.mjs"

/** Prints the lines for the focus pages. */
export async function checkFocus(dir, origin) {
  const pages = ["focus", "focus-text", "focus-limit", "focus-many", "policy-focus"]
  const report = await reportOf(dir, origin, pages, [DESKTOP, TOUCH])
  const focusOf = (page, viewport = DESKTOP) =>
    findingsOf(report, page, viewport).filter(({ check }) => check === "focus")
  const selectorsOf = (findings) => findings.map(({ selector }) => selector)
  const notRunOf = (page, viewport) =>
    report.not_run.filter((entry) => entry.page === page && (viewport === undefined || entry.viewport === viewport))
  const stops = focusOf("focus")
  const shows = (...ids) => ids.every((id) => !selectorsOf(stops).includes(`#${id}`))
  const names = (selector) =>
    has(stops, "no_focus_indicator", (finding) => finding.selector === selector && finding.severity === "fail")
  const evidence = JSON.stringify(stops)
  check("a link with the browser's own ring is no focus finding", shows("ring"), evidence)
  check(
    "a link with its outline off and nothing else is a focus finding, named by its selector and markup",
    names("#plain") &&
      has(stops, "no_focus_indicator", ({ excerpt }) => excerpt === '<a id="plain" class="bare" href="#">'),
    evidence,
  )
  check(
    "a button in a wrapper that draws a ring, and a text field with its outline off, are no focus finding",
    shows("wrapped", "text-field"),
    evidence,
  )
  check("a button whose ::after draws a border on :focus-visible is no focus finding", shows("marked"), evidence)
  check("a link whose background changes over two seconds on focus is no focus finding", shows("slow"), evidence)
  check(
    "a hidden checkbox whose label draws an outline on input:focus-visible + label is no focus finding",
    shows("hidden-box"),
    evidence,
  )
  check("a link moved off the screen that moves into view on focus is no focus finding", shows("slide"), evidence)
  check("a div with tabindex=0 and its outline off is a focus finding", names("#div-stop"), evidence)
  check(
    "a link after a frame of two links is a focus finding: the walk went past the frame",
    names("#after-frame"),
    evidence,
  )
  check(
    "a button inside an open shadow tree with its outline off is a focus finding whose selector goes through the host",
    names("#focus-shadow >>> #deep"),
    evidence,
  )
  check(
    "only the four stops that show nothing are named, in the page's order, and the walk ended without not_run",
    only(selectorsOf(stops), ["#plain", "#div-stop", "#after-frame", "#focus-shadow >>> #deep"]) &&
      !notRunOf("focus").some(({ check }) => check === "focus"),
    JSON.stringify({ stops, not_run: notRunOf("focus") }),
  )
  const text = report.findings.filter(({ page }) => page === "focus-text")
  check(
    "a textarea and a content-editable element that insert a tab on Tab are no finding, and the page printed no console error",
    text.length === 0 && !notRunOf("focus-text").some(({ check }) => check === "focus"),
    JSON.stringify({ text, not_run: notRunOf("focus-text") }),
  )
  const exact = notRunOf("focus-limit")
  check(
    "a page with exactly as many stops as the limit, all with the browser's ring, is no finding and no stop_limit",
    focusOf("focus-limit").length === 0 && exact.length === 0,
    JSON.stringify({ findings: focusOf("focus-limit"), not_run: exact }),
  )
  const many = notRunOf("focus-many").filter(({ check }) => check === "focus")
  check(
    "a page with more stops than the limit, all with the browser's ring, is no finding and its walk is not_run as stop_limit",
    MANY_STOPS > MAX_STOPS &&
      focusOf("focus-many").length === 0 &&
      many.length === 2 &&
      many.every(
        ({ reason, detail }) => reason === "stop_limit" && detail === `The walk ended after ${MAX_STOPS} stops.`,
      ),
    JSON.stringify(many),
  )
  const touch = focusOf("focus", TOUCH)
  check(
    "the focus check runs at the touch viewport and names the same stops",
    report.checks.includes("focus") &&
      only(selectorsOf(touch), selectorsOf(stops)) &&
      !notRunOf("focus", TOUCH).some(({ check }) => check === "focus"),
    JSON.stringify({ touch, not_run: notRunOf("focus", TOUCH) }),
  )
  const policy = focusOf("policy-focus")
  check(
    "the focus check runs under a strict Content-Security-Policy and Trusted Types",
    only(selectorsOf(policy), ["#policy-bare"]) &&
      only(selectorsOf(focusOf("policy-focus", TOUCH)), ["#policy-bare"]) &&
      notRunOf("policy-focus").length === 0,
    JSON.stringify({ policy, not_run: notRunOf("policy-focus") }),
  )
}
