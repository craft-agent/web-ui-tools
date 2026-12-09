/** The lines of `check-page.mjs` for overflow, errors, requests, images, frames and the checks under a strict policy. */
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BROKEN_DATA } from "./check-page-fixtures.mjs"
import { DESKTOP, PHONE, TOUCH, call, findingsOf, has, only, ranAll, reportOf } from "./check-page-call.mjs"
import { OUTSIDE, check } from "./check-shared.mjs"

/** Prints the line that shows a check writes no file: the output directory it is given is not made. */
async function checkWritesNoFile(dir, origin) {
  const made = await mkdtemp(join(tmpdir(), "check-page-"))
  try {
    const target = join(made, "missing", "out")
    const { status, result } = await call(
      dir,
      [{ name: "clean", url: `${origin}/clean` }],
      [DESKTOP],
      ["--output-dir", target],
    )
    const left = await readdir(made)
    check(
      "the check writes no file: the output directory it was given is not made",
      status === 0 && result?.findings.length === 0 && left.length === 0,
      JSON.stringify({ status, findings: result?.findings, left }),
    )
  } finally {
    await rm(made, { recursive: true, force: true })
  }
}

/** Prints the lines for the pages of the checks other than accessibility and focus. */
export async function checkPages(dir, origin, lazyRequests) {
  const clean = await reportOf(dir, origin, ["clean"], [DESKTOP, TOUCH])
  check(
    "a clean page runs all six checks at desktop and touch sizes with no findings or not_run",
    ranAll(clean) &&
      only(clean.viewports, [DESKTOP, TOUCH]) &&
      clean.findings.length === 0 &&
      clean.not_run.length === 0,
    JSON.stringify(clean),
  )

  await checkWritesNoFile(dir, origin)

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
