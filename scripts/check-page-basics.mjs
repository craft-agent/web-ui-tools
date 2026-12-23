/** The lines of `check-page.mjs` for overflow, errors, requests, images, frames, pages that leave, pages that end at another address and strict policies. */
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BROKEN_DATA, MOVED_TO, SAID_BEFORE_LEAVING, SHOWN_ADDRESS } from "./check-page-fixtures.mjs"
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
  const leaving = await reportOf(dir, origin, ["redirect", "leave-meta", "leave-script"], [DESKTOP])
  const stopped = leaving.not_run.filter((entry) => entry.page === "redirect")
  check(
    "a page that redirects to a host outside the rule is redirect_blocked with the host, and has no finding",
    stopped.length === 1 &&
      stopped[0].reason === "redirect_blocked" &&
      stopped[0].detail?.includes(OUTSIDE) === true &&
      findingsOf(leaving, "redirect").length === 0,
    JSON.stringify({ stopped, findings: findingsOf(leaving, "redirect") }),
  )
  for (const [page, how] of [
    ["leave-meta", "a meta refresh"],
    ["leave-script", "a script"],
  ]) {
    const entries = leaving.not_run.filter((entry) => entry.page === page)
    const findings = findingsOf(leaving, page)
    check(
      `a page that leaves by ${how} for a host outside the rule is redirect_blocked with the host, and reports only what it showed until then`,
      entries.length === 1 &&
        entries[0].reason === "redirect_blocked" &&
        entries[0].detail?.includes(OUTSIDE) === true &&
        only(
          findings.map(({ rule }) => rule),
          ["console_error", "subresource_status"],
        ) &&
        has(findings, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_LEAVING) &&
        has(findings, "subresource_status", ({ excerpt }) => excerpt.endsWith("/missing.png")),
      JSON.stringify({ entries, findings }),
    )
  }
  check(
    "the checks that read the ready page run on none of the three, and the host they went to is among the blocked",
    only(leaving.checks, ["errors", "requests"]) &&
      leaving.blocked.some(({ host, port, kinds }) => host === OUTSIDE && port === 443 && kinds.includes("document")),
    JSON.stringify({ checks: leaving.checks, blocked: leaving.blocked }),
  )
  const back = await reportOf(dir, origin, ["leave-back"], [DESKTOP])
  const stayed = findingsOf(back, "leave-back")
  check(
    "a page that starts for a host outside the rule and takes that back is read as it was served",
    ranAll(back) &&
      back.not_run.length === 0 &&
      has(stayed, "image-alt", ({ selector }) => selector === "#leaving-bare") &&
      has(stayed, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_LEAVING),
    JSON.stringify({ not_run: back.not_run, findings: stayed }),
  )
  const moved = await reportOf(
    dir,
    origin,
    ["clean", "moved-redirect", "moved-meta", "moved-script", "moved-history"],
    [DESKTOP],
  )
  const endedAt = (page) => moved.redirected.filter((entry) => entry.page === page)
  const endedOnlyAt = (entries, path) =>
    entries.length === 1 &&
    entries[0].viewport === DESKTOP &&
    entries[0].color_scheme === "light" &&
    entries[0].url === `${origin}${path}`
  for (const [page, how] of [
    ["moved-redirect", "whose response redirects"],
    ["moved-meta", "that goes on by a meta refresh"],
    ["moved-script", "that goes on by a script"],
  ]) {
    const entries = endedAt(page)
    const findings = findingsOf(moved, page)
    check(
      `a page ${how} to another page of its server is read as the page it reached, and redirected says where it ended`,
      endedOnlyAt(entries, MOVED_TO) &&
        has(findings, "button-name", ({ selector }) => selector === "#bare-button") &&
        !has(findings, "image-alt"),
      JSON.stringify({ entries, findings }),
    )
  }
  const shown = endedAt("moved-history")
  const served = findingsOf(moved, "moved-history")
  check(
    "a page that changes its own address is read as it was served, and redirected says where it ended",
    endedOnlyAt(shown, SHOWN_ADDRESS) && has(served, "image-alt", ({ selector }) => selector === "#moved-bare"),
    JSON.stringify({ entries: shown, findings: served }),
  )
  check(
    "redirected lists the loads that ended elsewhere in the call's order, and not the page that stayed",
    only(
      moved.redirected.map(({ page }) => page),
      ["moved-redirect", "moved-meta", "moved-script", "moved-history"],
    ) && moved.not_run.length === 0,
    JSON.stringify({ redirected: moved.redirected, not_run: moved.not_run }),
  )
  const spelled = await call(dir, [{ name: "spelled", url: `${origin}/spelled|so` }], [DESKTOP])
  check(
    "a page asked for under another spelling than the browser's is not in redirected",
    spelled.status === 0 &&
      spelled.result?.redirected.length === 0 &&
      spelled.result.not_run.length === 0 &&
      spelled.result.findings.length === 0,
    JSON.stringify(spelled),
  )
  check(
    "a page the rule stopped is in not_run, not in redirected",
    only(
      leaving.not_run.map(({ page, reason }) => `${page} ${reason}`),
      ["redirect redirect_blocked", "leave-meta redirect_blocked", "leave-script redirect_blocked"],
    ) && leaving.redirected.length === 0,
    JSON.stringify({ redirected: leaving.redirected, not_run: leaving.not_run }),
  )
  const refusal = await call(dir, [{ name: "outside", url: `http://${OUTSIDE}/` }], [DESKTOP])
  check(
    "a URL outside the rule is refused before the browser starts",
    refusal.status !== 0 && refusal.error?.code === "forbidden" && refusal.error.details?.reason === "host_not_allowed",
    JSON.stringify(refusal),
  )
}
