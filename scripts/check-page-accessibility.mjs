/** The lines of `check-page.mjs` for the accessibility check. */
import { DESKTOP, TOUCH, findingsOf, only, reportOf, rulesOf } from "./check-page-call.mjs"
import { check } from "./check-shared.mjs"

/** Prints the lines for the accessibility pages. */
export async function checkAccessibility(dir, origin) {
  const pages = [
    "a11y-faults",
    "undecided",
    "shadow-faults",
    "own-axe",
    "module-loader",
    "policy-faults",
    "video",
    "a11y-fade",
    "a11y-long-fade",
  ]
  const report = await reportOf(dir, origin, pages, [DESKTOP, TOUCH])
  const broken = findingsOf(report, "a11y-faults")
  const byRule = (rule) => broken.find((finding) => finding.rule === rule)
  check(
    "one finding for each rule a page breaks: three fail, the lesser one warns, buttons counted and every element named",
    only(rulesOf(broken), ["button-name", "color-contrast", "html-xml-lang-mismatch", "image-alt"]) &&
      ["image-alt", "button-name", "color-contrast"].every((rule) => byRule(rule).severity === "fail") &&
      broken.at(-1).rule === "html-xml-lang-mismatch" &&
      broken.at(-1).severity === "warn" &&
      byRule("button-name").count === 2 &&
      byRule("button-name").selector === "#first-button" &&
      byRule("image-alt").selector === "#bare-image" &&
      byRule("image-alt").count === undefined &&
      byRule("color-contrast").selector === "#faint",
    JSON.stringify(broken),
  )
  const touch = findingsOf(report, "a11y-faults", TOUCH)
  check(
    "the accessibility check runs at the touch viewport too",
    report.checks.includes("accessibility") &&
      only(rulesOf(touch), rulesOf(broken)) &&
      !report.not_run.some(({ page, viewport }) => page === "a11y-faults" && viewport === TOUCH),
    JSON.stringify({ touch, not_run: report.not_run }),
  )
  const undecided = report.not_run.filter(({ page }) => page === "undecided")
  check(
    "text over an image is undecided, not a finding",
    undecided.length === 2 &&
      undecided.every(
        (entry) =>
          entry.check === "accessibility" &&
          entry.reason === "undecided" &&
          entry.rule === "color-contrast" &&
          entry.detail === "1 element",
      ) &&
      report.findings.every(({ page, rule }) => page !== "undecided" || rule !== "color-contrast"),
    JSON.stringify(undecided),
  )
  /** Whether the page has one contrast finding at the viewport: `#real`, a fail, with no count. */
  const onlyReal = (page, viewport) => {
    const seen = findingsOf(report, page, viewport)
    return (
      only(rulesOf(seen), ["color-contrast"]) &&
      seen[0].selector === "#real" &&
      seen[0].severity === "fail" &&
      seen[0].count === undefined
    )
  }
  for (const viewport of [DESKTOP, TOUCH]) {
    check(
      `after a fade, only the faint text is a finding (${viewport})`,
      onlyReal("a11y-fade", viewport) &&
        !report.not_run.some((entry) => entry.page === "a11y-fade" && entry.viewport === viewport),
      JSON.stringify({ fade: findingsOf(report, "a11y-fade", viewport), not_run: report.not_run }),
    )
    const longUndecided = report.not_run.filter(
      (entry) => entry.page === "a11y-long-fade" && entry.viewport === viewport,
    )
    check(
      `a fade that outlasts the wait is undecided, and the static faint text is still a finding (${viewport})`,
      onlyReal("a11y-long-fade", viewport) &&
        longUndecided.length === 1 &&
        longUndecided[0].check === "accessibility" &&
        longUndecided[0].reason === "undecided" &&
        longUndecided[0].rule === "color-contrast" &&
        String(longUndecided[0].detail).includes("transition"),
      JSON.stringify({ long: findingsOf(report, "a11y-long-fade", viewport), not_run: longUndecided }),
    )
  }
  const shadow = findingsOf(report, "shadow-faults")
  check(
    "a fault inside an open shadow tree is found, and its selector goes through the host",
    only(rulesOf(shadow), ["button-name"]) && shadow[0].selector === "#shadow-host >>> button",
    JSON.stringify(shadow),
  )
  for (const [page, what] of [
    ["own-axe", "a page with an axe of its own sees no other value and no new global, and is still checked"],
    ["module-loader", "a page with a module loader is never called by the rules, and is still checked"],
  ]) {
    const seen = report.findings.filter((finding) => finding.page === page)
    check(
      what,
      seen.length === 2 &&
        seen.every(({ check, rule }) => check === "accessibility" && rule === "button-name") &&
        !report.not_run.some((entry) => entry.page === page),
      JSON.stringify({ seen, not_run: report.not_run }),
    )
  }
  const policy = findingsOf(report, "policy-faults")
  check(
    "the page under a strict Content-Security-Policy runs the accessibility check",
    only(rulesOf(policy), ["image-alt"]) &&
      policy[0].check === "accessibility" &&
      !report.not_run.some(({ page }) => page === "policy-faults"),
    JSON.stringify({ policy, not_run: report.not_run }),
  )
  const video = report.not_run.filter(({ page }) => page === "video")
  const undecidedRules = video.filter(({ reason }) => reason === "undecided").map(({ rule }) => rule)
  check(
    "an autoplaying video that never loads does not stop the accessibility check: its captions and its audio are undecided",
    report.checks.includes("accessibility") &&
      video.every(({ reason }) => reason !== "check_failed") &&
      video.every(({ check }) => check === "accessibility") &&
      [...new Set(undecidedRules)].sort().join() === "no-autoplay-audio,video-caption" &&
      !report.findings.some(({ page, check }) => page === "video" && check === "accessibility"),
    JSON.stringify({ video, findings: report.findings.filter(({ page }) => page === "video") }),
  )
}
