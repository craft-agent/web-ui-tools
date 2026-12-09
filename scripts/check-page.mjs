/** Checks real pages through the built command line: exit 0 passed, 1 failed, 2 not run. */
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { BROKEN_DATA, IGNORED, serve } from "./check-page-fixtures.mjs"
import { EXIT_FAILED, OUTSIDE, ROOT, check, failures, listen, notRun, stateDir } from "./check-shared.mjs"

const CLI = join(ROOT, "dist", "cli.js")
const TOOL = "webui_page_read"
const DESKTOP = "1280x800"
const PHONE = "375x812"
const TOUCH = `${PHONE}-touch`
const CHECKS = ["overflow", "accessibility", "errors", "requests", "images"]

function call(dir, pages, viewports) {
  const input = { method: "check", pages, viewports, color_schemes: ["light"], ignore_console: [IGNORED] }
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [CLI, "run", TOOL, "--cwd", ROOT, "--state-dir", dir],
      (error, stdout, stderr) => {
        try {
          resolve({ status: error?.code ?? 0, ...JSON.parse(stdout) })
        } catch {
          reject(error ?? new Error(`The command did not give a JSON result: ${stderr}`))
        }
      },
    )
    child.stdin.on("error", reject)
    child.stdin.end(JSON.stringify(input))
  })
}

async function reportOf(dir, origin, names, viewports) {
  const pages = names.map((name) => ({ name, url: `${origin}/${name}` }))
  const callResult = await call(dir, pages, viewports)
  const { status, result, error } = callResult
  if (status !== 0 || result === undefined) throw new Error(`The command failed: ${JSON.stringify(error)}`)
  const engine = result.not_run.find(({ reason }) => reason === "engine_missing" || reason === "engine_mismatch")
  if (engine) notRun(`${engine.reason}; run: ${engine.action}`)
  return result
}

function ranAll(report) {
  return only(report.checks, CHECKS)
}

function findingsOf(report, page, viewport = DESKTOP) {
  return report.findings.filter((finding) => finding.page === page && finding.viewport === viewport)
}

function rulesOf(findings) {
  return findings.map(({ rule }) => rule).sort()
}

function has(findings, rule, matches = () => true) {
  return findings.some((finding) => finding.rule === rule && matches(finding))
}

function only(list, expected) {
  return list.length === expected.length && expected.every((value, index) => list[index] === value)
}

async function checkPages(dir, origin, lazyRequests) {
  const clean = await reportOf(dir, origin, ["clean"], [DESKTOP, TOUCH])
  check(
    "a clean page runs all five checks at desktop and touch sizes with no findings or not_run",
    ranAll(clean) &&
      only(clean.viewports, [DESKTOP, TOUCH]) &&
      clean.findings.length === 0 &&
      clean.not_run.length === 0,
    JSON.stringify(clean),
  )

  const report = await reportOf(
    dir,
    origin,
    ["faults", "clipped", "outermost", "rtl", "images", "frames", "policy", "missing-page"],
    [DESKTOP],
  )
  const faults = findingsOf(report, "faults")
  check(
    "errors, the missing image and the wide block are found; the ignored and blocked ones are not",
    only(
      faults.map(({ rule }) => rule),
      ["horizontal_overflow", "page_error", "console_error", "image_broken", "subresource_status"],
    ) &&
      has(faults, "horizontal_overflow", ({ selector }) => selector === "#wide") &&
      has(faults, "page_error", ({ excerpt }) => excerpt.includes("page threw")) &&
      has(faults, "console_error", ({ excerpt }) => excerpt === "page says error") &&
      has(faults, "image_broken", ({ selector }) => selector === "#missing") &&
      has(faults, "subresource_status", ({ excerpt }) => excerpt.endsWith("/missing.png")) &&
      report.blocked.some(({ host, port }) => host === OUTSIDE && port === 80),
    JSON.stringify({ faults, blocked: report.blocked }),
  )
  const clipped = findingsOf(report, "clipped")
  const outermost = findingsOf(report, "outermost")
  check(
    "clipped and fixed blocks are not overflow; only the outermost overflowing block is named",
    clipped.length === 0 &&
      outermost.length === 1 &&
      has(outermost, "horizontal_overflow", ({ selector }) => selector === "#outer"),
    JSON.stringify({ clipped, outermost }),
  )
  const rtl = findingsOf(report, "rtl")
  check(
    "on a right-to-left page the block past the left edge is named, and one past the right edge is not",
    rtl.length === 1 && has(rtl, "horizontal_overflow", ({ selector }) => selector === "#rtl-wide"),
    JSON.stringify(rtl),
  )

  const layout = await reportOf(dir, origin, ["no-meta"], [TOUCH, PHONE])
  check(
    "without viewport meta, the touch layout is too wide and the non-touch layout overflows",
    layout.findings.length === 2 &&
      has(layout.findings, "layout_wider_than_viewport", ({ viewport }) => viewport === TOUCH) &&
      has(layout.findings, "horizontal_overflow", ({ viewport }) => viewport === PHONE),
    JSON.stringify(layout.findings),
  )

  const images = findingsOf(report, "images").filter(({ check }) => check === "images")
  check(
    "unsized and zero-width SVGs and an untouched lazy image are not faults; shadow and data image faults are found",
    images.length === 2 &&
      lazyRequests.length === 0 &&
      has(images, "image_broken", ({ selector }) => selector === "#host >>> #shadow-image") &&
      has(
        images,
        "image_broken",
        ({ selector, excerpt }) => selector === "#data" && excerpt === BROKEN_DATA.slice(0, 64),
      ),
    JSON.stringify({ images, lazyRequests }),
  )
  const frames = report.not_run.filter(({ page }) => page === "frames")
  check(
    "one visible frame is reported; the hidden frame is not counted",
    frames.length === 1 && frames[0].reason === "frames_not_checked" && frames[0].detail === "1 frame",
    JSON.stringify(frames),
  )
  const policy = findingsOf(report, "policy")
  check(
    "the checks run under Content-Security-Policy and Trusted Types",
    ranAll(report) &&
      !report.not_run.some(({ page }) => page === "policy") &&
      only(
        policy.map(({ rule }) => rule),
        ["horizontal_overflow", "image_broken", "subresource_status"],
      ) &&
      has(policy, "horizontal_overflow", ({ selector }) => selector === "#policy-wide") &&
      has(policy, "image_broken", ({ selector }) => selector === "#policy-img"),
    JSON.stringify({ policy, not_run: report.not_run }),
  )
  const missing = findingsOf(report, "missing-page")
  check(
    "a page that answers 404 fails with page_status",
    has(missing, "page_status", ({ excerpt, severity }) => severity === "fail" && excerpt.startsWith("HTTP 404 ")),
    JSON.stringify(missing),
  )
  const refusal = await call(dir, [{ name: "outside", url: `http://${OUTSIDE}/` }], [DESKTOP])
  check(
    "a URL outside the rule is refused before the browser starts",
    refusal.status !== 0 && refusal.error?.code === "forbidden" && refusal.error.details?.reason === "host_not_allowed",
    JSON.stringify(refusal),
  )
}

async function checkAccessibility(dir, origin) {
  const pages = ["a11y-faults", "undecided", "shadow-faults", "own-axe", "module-loader", "policy-faults", "video"]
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

if (!existsSync(CLI)) notRun("dist/cli.js is missing; run pnpm run build.")

const lazyRequests = []
const server = serve(lazyRequests)
try {
  const port = await listen(server)
  const dir = stateDir(process.argv.slice(2), process.env)
  await checkPages(dir, `http://localhost:${port}`, lazyRequests)
  await checkAccessibility(dir, `http://localhost:${port}`)
} catch (error) {
  check("the pages could be checked", false, error.message)
} finally {
  server.close()
}
if (failures.length > 0) process.exitCode = EXIT_FAILED
