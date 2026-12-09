/** Checks real pages through the built command line: exit 0 passed, 1 failed, 2 not run. */
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import http from "node:http"
import { join } from "node:path"
import { EXIT_FAILED, ONE_PIXEL, OUTSIDE, ROOT, check, failures, listen, notRun, stateDir } from "./check-shared.mjs"

const CLI = join(ROOT, "dist", "cli.js")
const TOOL = "webui_page_read"
const DESKTOP = "1280x800"
const PHONE = "375x812"
const TOUCH = `${PHONE}-touch`
const CHECKS = ["overflow", "errors", "requests", "images"]
/** A policy that also disallows assigning strings to script sinks. */
const CSP = "default-src 'self'; script-src 'self'; require-trusted-types-for 'script'"
/** A marker for the console line the call asks to ignore. */
const IGNORED = "ignored by the call"
/** A data URL longer than the budget that cannot decode as an image. */
const BROKEN_DATA = `data:image/png;base64,${"A".repeat(100)}`

function html(body, viewport = true) {
  return `<!doctype html><meta charset="utf-8"><title>checked page</title>
${viewport ? '<meta name="viewport" content="width=device-width, initial-scale=1">' : ""}
<link rel="stylesheet" href="/fixture.css">${body}`
}

function serve(lazyRequests) {
  const clippedAndFixed = `<div style="width:200px;overflow-x:hidden"><div id="clipped" style="width:2000px">clipped</div></div>
<div id="fixed" style="position:fixed;width:2000px">fixed</div>`
  const pages = {
    "/clean": html('<p>Clean</p><img src="/ok.png" alt="ok">'),
    "/faults": html(`<div id="wide" style="width:1800px">wide</div>
<img id="missing" src="/missing.png" alt="missing"><img id="outside" src="http://${OUTSIDE}/image.png" alt="outside">
<script>console.error("page says error"); console.error(${JSON.stringify(IGNORED)}); throw new Error("page threw")</script>`),
    "/clipped": html(clippedAndFixed),
    "/outermost": html(
      `${clippedAndFixed}<div id="outer" style="width:1800px"><div id="inner" style="width:2000px">wide</div></div>`,
    ),
    "/rtl": html(`<body dir="rtl"><div id="rtl-wide" style="width:1800px">wide</div>
<div id="rtl-right" style="position:absolute;top:0;left:1500px;width:300px;height:10px"></div>`),
    "/no-meta": html('<div style="width:600px">wide</div>', false),
    "/images": html(`<img id="unsized" src="/unsized.svg" alt="SVG"><img id="zero" src="/zero.svg" alt="Zero-sized SVG">
<div id="host"></div><script src="/shadow.js"></script><img id="data" src="${BROKEN_DATA}" alt="data">
<div style="height:40000px"></div><img id="lazy" loading="lazy" src="/lazy.png" alt="lazy">`),
    "/frames": html('<iframe src="/clean"></iframe><iframe src="/clean" style="display:none"></iframe>'),
    "/policy": html('<div id="policy-wide">wide</div><img id="policy-img" src="/missing.png">'),
  }
  return http.createServer((request, response) => {
    const path = request.url
    if (Object.hasOwn(pages, path)) {
      response.setHeader("content-type", "text/html")
      if (path === "/policy") response.setHeader("content-security-policy", CSP)
      response.end(pages[path])
    } else if (path === "/fixture.css") {
      response.setHeader("content-type", "text/css")
      response.end("body{margin:0}#policy-wide{width:1800px}")
    } else if (path === "/ok.png" || path === "/lazy.png") {
      if (path === "/lazy.png") lazyRequests.push(path)
      response.setHeader("content-type", "image/png")
      response.end(ONE_PIXEL)
    } else if (path === "/unsized.svg" || path === "/zero.svg") {
      response.setHeader("content-type", "image/svg+xml")
      const size = path === "/zero.svg" ? ' width="0" height="0"' : ""
      response.end(`<svg xmlns="http://www.w3.org/2000/svg"${size}><circle cx="15" cy="15" r="10"/></svg>`)
    } else if (path === "/shadow.js") {
      response.setHeader("content-type", "text/javascript")
      response.end(`const shadow = document.querySelector("#host").attachShadow({ mode: "open" })
const image = new Image()
image.id = "shadow-image"
image.src = "/missing.png"
shadow.append(image)`)
    } else if (path === "/favicon.ico") {
      response.statusCode = 204
      response.end()
    } else {
      response.statusCode = 404
      response.end(html("<p>Not here</p>"))
    }
  })
}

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

function findingsOf(report, page) {
  return report.findings.filter((finding) => finding.page === page)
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
    "a clean page runs all four checks at desktop and touch sizes with no findings or not_run",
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

if (!existsSync(CLI)) notRun("dist/cli.js is missing; run pnpm run build.")

const lazyRequests = []
const server = serve(lazyRequests)
try {
  const port = await listen(server)
  await checkPages(stateDir(process.argv.slice(2), process.env), `http://localhost:${port}`, lazyRequests)
} catch (error) {
  check("the pages could be checked", false, error.message)
} finally {
  server.close()
}
if (failures.length > 0) process.exitCode = EXIT_FAILED
