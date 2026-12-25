/** The lines of `check-page.mjs` for overflow, errors, requests, images, frames, pages that leave, pages that end at another address, pages that go on while they are read and strict policies. */
import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  ARRIVES_SLOWLY,
  BROKEN_DATA,
  MISSING_MOVED,
  MOVED_TO,
  NOT_HERE,
  NO_ANSWER,
  SAID_BEFORE_GOING,
  SAID_BEFORE_LEAVING,
  SHOWN_ADDRESS,
  WENT_TO,
} from "./check-page-fixtures.mjs"
import { DESKTOP, PHONE, TOUCH, call, findingsOf, has, only, ranAll, reportOf, rulesOf } from "./check-page-call.mjs"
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
  const failed = await reportOf(dir, origin, ["moved-nowhere", "moved-missing", "missing-moved"], [DESKTOP])
  const nowhere = failed.not_run.filter((entry) => entry.page === "moved-nowhere")
  const beforeNowhere = findingsOf(failed, "moved-nowhere")
  check(
    "a page that goes on by itself to an address that does not answer is load_failed with the error and the address, reports only what it showed until then, and is not in redirected",
    nowhere.length === 1 &&
      nowhere[0].reason === "load_failed" &&
      nowhere[0].detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
      nowhere[0].detail.endsWith(` at ${origin}${NO_ANSWER}`) &&
      only(rulesOf(beforeNowhere), ["console_error", "page_failed", "subresource_status"]) &&
      has(
        beforeNowhere,
        "page_failed",
        ({ excerpt, severity }) => severity === "fail" && excerpt === nowhere[0].detail,
      ) &&
      has(beforeNowhere, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING) &&
      has(beforeNowhere, "subresource_status", ({ excerpt }) => excerpt.endsWith("/missing.png")) &&
      !failed.redirected.some(({ page }) => page === "moved-nowhere"),
    JSON.stringify({ entries: nowhere, findings: beforeNowhere, redirected: failed.redirected }),
  )
  const reached = failed.redirected.filter((entry) => entry.page === "moved-missing")
  const onMissing = findingsOf(failed, "moved-missing")
  const saidOnMissing = onMissing.filter(({ rule }) => rule === "console_error")
  check(
    "a page that goes on by itself to a page that answers 404 is read as that page, with a page_status that names it and without the browser's line about it",
    !failed.not_run.some(({ page }) => page === "moved-missing") &&
      reached.length === 1 &&
      reached[0].url === `${origin}${NOT_HERE}` &&
      has(
        onMissing,
        "page_status",
        ({ excerpt, severity }) => severity === "fail" && excerpt === `HTTP 404 ${origin}${NOT_HERE}`,
      ) &&
      saidOnMissing.length === 1 &&
      saidOnMissing[0].excerpt === SAID_BEFORE_GOING &&
      !has(onMissing, "image-alt"),
    JSON.stringify({ entries: reached, findings: onMissing, not_run: failed.not_run }),
  )
  const passed = failed.redirected.filter((entry) => entry.page === "missing-moved")
  const onPassed = findingsOf(failed, "missing-moved")
  const statusOnPassed = onPassed.filter(({ rule }) => rule === "page_status")
  check(
    "a page that answers 404 and goes on before it has loaded has a page_status with its own address, and is read as the page it reached",
    statusOnPassed.length === 1 &&
      statusOnPassed[0].excerpt === `HTTP 404 ${origin}${MISSING_MOVED}` &&
      statusOnPassed[0].count === undefined &&
      passed.length === 1 &&
      passed[0].url === `${origin}${MOVED_TO}` &&
      has(onPassed, "button-name", ({ selector }) => selector === "#bare-button"),
    JSON.stringify({ entries: passed, findings: onPassed }),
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
  const went = await reportOf(
    dir,
    origin,
    [
      "went-scroll",
      "went-focus",
      "went-again",
      "went-nowhere-scroll",
      "went-nowhere-focus",
      "went-back",
      "went-download",
      "went-late-download",
      "went-ready-download",
    ],
    [DESKTOP],
  )
  const notRunOf = (page) => went.not_run.filter((entry) => entry.page === page)
  const showedUntilGoing = (findings) =>
    only(
      findings.map(({ rule }) => rule),
      ["console_error", "subresource_status"],
    )
  for (const [page, when] of [
    ["went-scroll", "at its first scroll"],
    ["went-focus", "at its first focus"],
  ]) {
    const entries = notRunOf(page)
    const findings = findingsOf(went, page)
    check(
      `a page that goes on to another page of its server ${when} is navigated with the address, and reports only what it showed until then`,
      entries.length === 1 &&
        entries[0].reason === "navigated" &&
        entries[0].detail === `The page went on to ${origin}${WENT_TO} while it was read.` &&
        showedUntilGoing(findings) &&
        has(findings, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING) &&
        has(findings, "subresource_status", ({ excerpt }) => excerpt.endsWith("/missing.png")),
      JSON.stringify({ entries, findings }),
    )
  }
  const again = notRunOf("went-again")
  const saidAgain = findingsOf(went, "went-again")
  check(
    "a page that loads its own address again while it is read is navigated, and its entry says so",
    again.length === 1 &&
      again[0].reason === "navigated" &&
      again[0].detail === "The page loaded its address again while it was read." &&
      showedUntilGoing(saidAgain) &&
      saidAgain.every(({ count }) => count === undefined),
    JSON.stringify({ entries: again, findings: saidAgain }),
  )
  for (const [page, when] of [
    ["went-nowhere-scroll", "at its first scroll"],
    ["went-nowhere-focus", "at its first focus"],
  ]) {
    const entries = notRunOf(page)
    const findings = findingsOf(went, page)
    check(
      `a page that goes on ${when} to an address that does not answer is load_failed with the error and the address, and reports only what it showed until then`,
      entries.length === 1 &&
        entries[0].reason === "load_failed" &&
        entries[0].detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
        entries[0].detail.endsWith(` at ${origin}${NO_ANSWER}`) &&
        only(rulesOf(findings), ["console_error", "page_failed", "subresource_status"]) &&
        has(findings, "page_failed", ({ excerpt, severity }) => severity === "fail" && excerpt === entries[0].detail) &&
        has(findings, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING) &&
        has(findings, "subresource_status", ({ excerpt }) => excerpt.endsWith("/missing.png")),
      JSON.stringify({ entries, findings }),
    )
  }
  const takenBack = findingsOf(went, "went-back")
  check(
    "a page that starts for another page of its server and takes that back is read as it was served",
    notRunOf("went-back").length === 0 &&
      has(takenBack, "image-alt", ({ selector }) => selector === "#going-bare") &&
      has(takenBack, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING),
    JSON.stringify({ entries: notRunOf("went-back"), findings: takenBack }),
  )
  const downloaded = findingsOf(went, "went-download")
  check(
    "a page that starts a download at its first focus is read as it was served",
    notRunOf("went-download").length === 0 &&
      has(downloaded, "image-alt", ({ selector }) => selector === "#going-bare") &&
      has(downloaded, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING),
    JSON.stringify({ entries: notRunOf("went-download"), findings: downloaded }),
  )
  const downloadedLate = findingsOf(went, "went-late-download")
  check(
    "a page that starts at its first scroll a download that is answered once its warm-up has ended is read as it was served",
    notRunOf("went-late-download").length === 0 &&
      has(downloadedLate, "image-alt", ({ selector }) => selector === "#going-bare") &&
      has(downloadedLate, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING),
    JSON.stringify({ entries: notRunOf("went-late-download"), findings: downloadedLate }),
  )
  const downloadedOnceReady = findingsOf(went, "went-ready-download")
  check(
    "a page whose download is still under way when its wait for quiet has run out is read as it was served once the download is answered",
    notRunOf("went-ready-download").length === 0 &&
      has(downloadedOnceReady, "image-alt", ({ selector }) => selector === "#going-bare") &&
      has(downloadedOnceReady, "console_error", ({ excerpt }) => excerpt === SAID_BEFORE_GOING),
    JSON.stringify({ entries: notRunOf("went-ready-download"), findings: downloadedOnceReady }),
  )
  check(
    "a page that went on while it was read is in not_run, as navigated or as load_failed, not in redirected",
    only(
      went.not_run.map(({ page, reason }) => `${page} ${reason}`),
      [
        "went-scroll navigated",
        "went-focus navigated",
        "went-again navigated",
        "went-nowhere-scroll load_failed",
        "went-nowhere-focus load_failed",
      ],
    ) && went.redirected.length === 0,
    JSON.stringify({ redirected: went.redirected, not_run: went.not_run }),
  )
  const later = await reportOf(dir, origin, ["went-later"], [DESKTOP], { wait_for: "#arrived-slowly" })
  const arrived = findingsOf(later, "went-later")
  check(
    "a page that goes on to the page its wait_for names is read as that page once it has loaded, and redirected says where it ended",
    later.not_run.length === 0 &&
      later.redirected.length === 1 &&
      later.redirected[0].page === "went-later" &&
      later.redirected[0].url === `${origin}${ARRIVES_SLOWLY}` &&
      has(arrived, "button-name", ({ selector }) => selector === "#slow-bare-button") &&
      !has(later.findings, "image_loading"),
    JSON.stringify({ not_run: later.not_run, redirected: later.redirected, findings: later.findings }),
  )
  const refusal = await call(dir, [{ name: "outside", url: `http://${OUTSIDE}/` }], [DESKTOP])
  check(
    "a URL outside the rule is refused before the browser starts",
    refusal.status !== 0 && refusal.error?.code === "forbidden" && refusal.error.details?.reason === "host_not_allowed",
    JSON.stringify(refusal),
  )
}
