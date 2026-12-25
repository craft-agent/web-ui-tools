// Loads pages this script serves itself in the real browser, through the page
// loader and the built driver, and checks what comes back. It also asks the
// built command line where the browser is. It is no part of `pnpm test`: it
// needs the engine a person installs (`engine install`) and the built files
// (`pnpm run build`). Exit 0: every check passed. 1: one failed. 2: not run,
// since the engine or the build is missing.
import { execFileSync } from "node:child_process"
import dgram from "node:dgram"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import {
  CLI_FILE,
  EXIT_FAILED,
  ONE_PIXEL,
  OUTSIDE,
  ROOT,
  check,
  engineStatus,
  failures,
  isExecutable,
  listen,
  notRun,
  stateDir,
} from "./check-shared.mjs"

const CLI = "web-ui-tools-cli"
/** How much of a load's JSON a failed check shows. */
const DETAIL_LIMIT = 300
/** The page's time of the calls whose page starts for an address that is never answered: a few seconds, which that navigation is waited for. */
const SHORT_PAGE_MS = 4_000
/** What each of the calls whose page starts for an address that is never answered gets: it ends long before a check's 300 seconds if the page is still waited for. */
const SHORT_CALL_MS = 30_000
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** The page under check: it asks for things inside and outside the rule in every way a page can. */
function page(outside) {
  return `<!doctype html><title>checked page</title>
<style>body{margin:0}.tall{height:3000px}</style>
<a href="#one" id="one">one</a> <button id="two">two</button>
<img src="/ok.png" alt="ok"><img src="/missing.png" alt="missing"><img src="http://${outside}/img.png" alt="outside">
<div class="tall"></div><img loading="lazy" src="/lazy.png" alt="lazy">
<script>
  console.error("page says error")
  setTimeout(() => { throw new Error("page threw") }, 0)
  fetch("http://${outside}/fetch").catch(() => {})
  fetch("https://secure.test/x").catch(() => {})
  try { new WebSocket("ws://${outside}/ws") } catch {}
  try { new SharedWorker("/shared.js") } catch {}
  new Worker("/worker.js")
  window.candidates = async (port) => {
    if (typeof RTCPeerConnection === "undefined") return 0
    const connection = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:" + port }] })
    connection.createDataChannel("x")
    let found = 0
    connection.onicecandidate = (event) => { if (event.candidate) found += 1 }
    await connection.setLocalDescription(await connection.createOffer())
    await new Promise((done) => setTimeout(done, 2000))
    return found
  }
</script>`
}

function serve(outside) {
  return http.createServer((request, response) => {
    const script = (source) => {
      response.setHeader("content-type", "text/javascript")
      response.end(source)
    }
    const html = (source) => {
      response.setHeader("content-type", "text/html")
      response.end(source)
    }
    if (request.url === "/") {
      response.setHeader("content-type", "text/html")
      response.end(page(outside))
    } else if (request.url === "/shared.js") script(`fetch("http://${outside}/from-shared").catch(() => {})`)
    else if (request.url === "/worker.js") script(`fetch("http://${outside}/from-worker").catch(() => {})`)
    else if (request.url === "/redirect") {
      response.statusCode = 302
      response.setHeader("location", `http://${outside}/landed`)
      response.end()
    } else if (request.url === "/leaves") {
      response.setHeader("content-type", "text/html")
      response.end(
        `<!doctype html><title>leaves</title><meta http-equiv="refresh" content="0; URL=http://${outside}/landed"><p>leaves</p>`,
      )
    } else if (request.url === "/moved") {
      response.statusCode = 302
      response.setHeader("location", "/landed")
      response.end()
    } else if (request.url === "/landed") html(`<!doctype html><title>landed</title><p>landed</p>`)
    else if (request.url === "/goes-on") {
      html(`<!doctype html><title>goes on</title><meta http-equiv="refresh" content="0; URL=/landed"><p>goes on</p>`)
    } else if (request.url === "/pushes") {
      html(`<!doctype html><title>pushes</title><script>history.replaceState(null, "", "/pushed?tab=2")</script>`)
    } else if (request.url === "/spelled%7Cso") html(`<!doctype html><title>spelled</title><p>spelled</p>`)
    else if (request.url === "/goes-while-read") {
      html(
        `<!doctype html><title>goes while read</title><p>goes while it is read</p><div style="height:3000px"></div><script>addEventListener("scroll", () => { location.href = "/landed" }, { once: true })</script>`,
      )
    } else if (request.url === "/goes-nowhere") {
      html(`<!doctype html><title>goes nowhere</title><meta http-equiv="refresh" content="0; URL=/no-answer">`)
    } else if (request.url === "/no-answer") request.socket.destroy()
    else if (request.url === "/goes-at-focus") {
      html(
        `<!doctype html><title>goes at its first focus</title><button type="button">A stop</button><script>addEventListener("focusin", () => { location.href = "/never-answered" }, { once: true })</script>`,
      )
    } else if (request.url === "/goes-nowhere-at-focus") {
      html(
        `<!doctype html><title>goes nowhere at its first focus</title><button type="button">A stop</button><script>addEventListener("focusin", () => { location.href = "/no-answer" }, { once: true })</script>`,
      )
    } else if (request.url === "/goes-at-scroll") {
      html(
        `<!doctype html><title>goes at its first scroll</title><p>goes at its first scroll</p><div style="height:3000px"></div><script>addEventListener("scroll", () => { location.href = "/never-answered" }, { once: true })</script>`,
      )
    } else if (request.url === "/never-answered") {
      // Left unanswered: the connection ends when the load's context closes.
    } else if (request.url === "/undecoded") {
      response.setHeader("content-encoding", "gzip")
      html(`<!doctype html><title>undecoded</title><p>not gzip</p>`)
    } else if (request.url === "/goes-missing") {
      html(`<!doctype html><title>goes missing</title><meta http-equiv="refresh" content="0; URL=/missing">`)
    } else if (request.url === "/missing") {
      response.statusCode = 404
      html(`<!doctype html><title>missing</title><p>missing</p>`)
    } else if (request.url === "/ok.png" || request.url === "/lazy.png") {
      response.setHeader("content-type", "image/png")
      response.end(ONE_PIXEL)
    } else {
      response.statusCode = 404
      response.end("not here")
    }
  })
}

/** How many browser processes still name the directory on their command line. */
function browsersOf(directory) {
  try {
    return execFileSync("pgrep", ["-f", directory], { encoding: "utf8" }).split("\n").filter(Boolean).length
  } catch (error) {
    // pgrep exits 1 when nothing matches; anything else means it could not look.
    return error.status === 1 ? 0 : undefined
  }
}

if (!existsSync(join(ROOT, "dist", "driver.js"))) notRun("dist/driver.js is missing; run pnpm run build.")
if (!existsSync(CLI_FILE)) notRun("dist/cli.js is missing; run pnpm run build.")

const bundleDir = mkdtempSync(join(tmpdir(), "check-engine-"))
const reached = []
const packets = []
const outsideServer = http.createServer((request, response) => {
  reached.push(request.url)
  response.end("outside")
})
const stun = dgram.createSocket("udp4")
stun.on("message", (message) => packets.push(message.length))
let insideServer

try {
  await build({
    entryPoints: [join(ROOT, "src", "core", "page", "load.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: join(bundleDir, "load.mjs"),
    logLevel: "silent",
  })
  const { loadPages } = await import(pathToFileURL(join(bundleDir, "load.mjs")).href)

  const outsidePort = await listen(outsideServer)
  await new Promise((done) => stun.bind(0, "127.0.0.1", done))
  insideServer = serve(`${OUTSIDE}:${outsidePort}`)
  const insidePort = await listen(insideServer)
  const origin = `http://localhost:${insidePort}`

  const context = {
    cwd: ROOT,
    ownDir: ROOT,
    stateDir: stateDir(process.argv.slice(2), process.env),
    options: {},
    runtime: { cli: CLI, env: process.env },
  }
  const viewport = { width: 800, height: 600 }
  const loads = [
    {
      id: "page",
      url: `${origin}/`,
      viewport,
      colorScheme: "light",
      steps: [
        {
          kind: "evaluate",
          script: "() => ({ title: document.title, lazy: document.images[3].naturalWidth, y: window.scrollY })",
        },
        { kind: "evaluate", script: "(port) => window.candidates(port)", arg: stun.address().port },
        {
          kind: "tab",
          max: 5,
          script: "() => ({ id: document.activeElement?.id ?? null, done: document.activeElement === document.body })",
        },
        { kind: "screenshot", name: "page" },
      ],
    },
    { id: "redirect", url: `${origin}/redirect`, viewport, colorScheme: "light" },
    {
      id: "leaves",
      url: `${origin}/leaves`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    {
      id: "moved",
      url: `${origin}/moved`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    {
      id: "goes-on",
      url: `${origin}/goes-on`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    { id: "pushes", url: `${origin}/pushes`, viewport, colorScheme: "light" },
    { id: "spelled", url: `${origin}/spelled|so`, viewport, colorScheme: "light" },
    {
      id: "goes-while-read",
      url: `${origin}/goes-while-read`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    {
      id: "goes-nowhere",
      url: `${origin}/goes-nowhere`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    {
      id: "goes-missing",
      url: `${origin}/goes-missing`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    {
      id: "missing",
      url: `${origin}/missing`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
    { id: "no-answer", url: `${origin}/no-answer`, viewport, colorScheme: "light" },
    {
      id: "undecoded",
      url: `${origin}/undecoded`,
      viewport,
      colorScheme: "light",
      steps: [{ kind: "evaluate", script: "() => document.title" }],
    },
  ]

  let scratch
  await loadPages(context, { loads }, (pages) => {
    if (!pages.available) notRun(`the engine is ${pages.status}; run: ${pages.command}`)
    console.log(`browser ${pages.browserVersion}`)
    const [
      main,
      redirect,
      leaves,
      moved,
      goesOn,
      pushes,
      spelled,
      goesWhileRead,
      goesNowhere,
      goesMissing,
      missing,
      noAnswer,
      undecoded,
    ] = pages.loads
    const blocked = (host, port) => main.blocked.find((entry) => entry.host === host && entry.port === port)
    const outside = blocked(OUTSIDE, outsidePort)
    const [facts, candidates, walk, shot] = main.steps

    check(
      "the page loads",
      main.outcome === "loaded" && main.status === 200,
      JSON.stringify(main).slice(0, DETAIL_LIMIT),
    )
    check(
      "its console error is handed back",
      main.console.some((entry) => entry.text === "page says error"),
    )
    check(
      "its uncaught error is handed back",
      main.page_errors.includes("page threw"),
      JSON.stringify(main.page_errors),
    )
    check(
      "a missing image is an HTTP failure, not a blocked request",
      main.http_failures.some((entry) => entry.url.endsWith("/missing.png") && entry.status === 404),
      JSON.stringify(main.http_failures),
    )
    check(
      "an image, a fetch, a WebSocket, a worker and a shared worker outside the rule are blocked",
      outside !== undefined &&
        outside.count >= 5 &&
        ["fetch", "image", "websocket"].every((kind) => outside.kinds.includes(kind)),
      JSON.stringify(main.blocked),
    )
    check("an https request outside the rule is blocked", blocked("secure.test", 443) !== undefined)
    check(
      "no request outside the rule is a failed request",
      main.failed_requests.every((entry) => !entry.url.includes(OUTSIDE)),
    )
    check(
      "a script is evaluated in the page, after lazy content loaded and the page scrolled back",
      facts?.ok && facts.value.title === "checked page" && facts.value.lazy === 1 && facts.value.y === 0,
      JSON.stringify(facts),
    )
    check("WebRTC gathers no candidate", candidates?.ok && candidates.value === 0, JSON.stringify(candidates))
    check(
      "Tab walks the focus stops and stops when told",
      walk?.ok && walk.presses === 3 && walk.values.map((value) => value.id).join() === "one,two,",
      JSON.stringify(walk),
    )
    const image = shot?.ok ? readFileSync(shot.path) : Buffer.alloc(0)
    check(
      "a screenshot of the whole page is in the scratch directory",
      shot?.ok &&
        shot.width === viewport.width &&
        shot.height > viewport.height &&
        image.subarray(0, 8).equals(PNG_SIGNATURE),
      JSON.stringify(shot),
    )
    if (shot?.ok) scratch = dirname(shot.path)
    check(
      "a page that redirects outside the rule is not loaded",
      redirect.outcome === "redirect_blocked" &&
        redirect.redirected_to === null &&
        redirect.blocked.some((entry) => entry.host === OUTSIDE),
      JSON.stringify(redirect).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that leaves for a host outside the rule once it has loaded is not loaded, and no step of it is answered",
      leaves.outcome === "redirect_blocked" &&
        leaves.status === 200 &&
        leaves.steps.length === 0 &&
        leaves.redirected_to === null &&
        leaves.blocked.some((entry) => entry.host === OUTSIDE),
      JSON.stringify(leaves).slice(0, DETAIL_LIMIT),
    )
    check("a page that stays where it was asked for names no address", main.redirected_to === null)
    check(
      "a page whose response redirects inside the rule is read as the page it reached and says where it ended",
      moved.outcome === "loaded" &&
        moved.redirected_to === `${origin}/landed` &&
        moved.steps[0]?.ok &&
        moved.steps[0].value === "landed",
      JSON.stringify(moved).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that goes on by itself inside the rule says where it ended, which its final URL does not",
      goesOn.final_url === `${origin}/goes-on` &&
        goesOn.redirected_to === `${origin}/landed` &&
        goesOn.steps[0]?.ok &&
        goesOn.steps[0].value === "landed",
      JSON.stringify(goesOn).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that changes its own address says where it ended",
      pushes.redirected_to === `${origin}/pushed?tab=2`,
      JSON.stringify(pushes).slice(0, DETAIL_LIMIT),
    )
    check(
      "an address the browser spells another way than the call names none",
      spelled.outcome === "loaded" &&
        spelled.redirected_to === null &&
        spelled.final_url?.endsWith("/spelled%7Cso") === true,
      JSON.stringify(spelled).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that goes on to another page while it is read is not read: its detail names the address, and no step of it is answered",
      goesWhileRead.outcome === "navigated" &&
        goesWhileRead.detail === `The page went on to ${origin}/landed while it was read.` &&
        goesWhileRead.status === 200 &&
        goesWhileRead.steps.length === 0 &&
        goesWhileRead.redirected_to === null,
      JSON.stringify(goesWhileRead).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that goes on by itself to an address that does not answer is a failed load that says so, and no step of it is answered",
      goesNowhere.outcome === "load_failed" &&
        goesNowhere.detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
        goesNowhere.detail.endsWith(` at ${origin}/no-answer`) &&
        goesNowhere.status === 200 &&
        goesNowhere.steps.length === 0 &&
        goesNowhere.redirected_to === null &&
        !goesNowhere.failed_requests.some((entry) => entry.url.endsWith("/no-answer")),
      JSON.stringify(goesNowhere).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page that goes on by itself to a page that answers 404 is read as that page, and its reply holds the status with the address",
      goesMissing.outcome === "loaded" &&
        goesMissing.redirected_to === `${origin}/missing` &&
        goesMissing.went_on_statuses.length === 1 &&
        goesMissing.went_on_statuses[0].url === `${origin}/missing` &&
        goesMissing.went_on_statuses[0].status === 404 &&
        goesMissing.steps[0]?.ok &&
        goesMissing.steps[0].value === "missing",
      JSON.stringify(goesMissing).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page asked for at an address that answers 404 has that status, and no status of a page it went on to",
      missing.outcome === "loaded" &&
        missing.status === 404 &&
        missing.final_url === `${origin}/missing` &&
        missing.went_on_statuses.length === 0 &&
        missing.redirected_to === null &&
        missing.steps[0]?.ok &&
        missing.steps[0].value === "missing",
      JSON.stringify(missing).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page asked for at an address that does not answer is a failed load that says so with the error and the address, and its own request is not among the failed ones",
      noAnswer.outcome === "load_failed" &&
        noAnswer.detail?.startsWith("The page did not load: net::ERR_") === true &&
        noAnswer.detail.endsWith(` at ${origin}/no-answer`) &&
        noAnswer.status === null &&
        noAnswer.redirected_to === null &&
        noAnswer.failed_requests.length === 0,
      JSON.stringify(noAnswer).slice(0, DETAIL_LIMIT),
    )
    check(
      "a page whose body cannot be decoded is a failed load that says so, with the address of its document and no status of it, and no step of it is answered",
      undecoded.outcome === "load_failed" &&
        undecoded.detail?.startsWith("The page did not load: net::ERR_") === true &&
        undecoded.detail.endsWith(` at ${origin}/undecoded`) &&
        undecoded.status === null &&
        undecoded.final_url === `${origin}/undecoded` &&
        undecoded.redirected_to === null &&
        undecoded.failed_requests.length === 0 &&
        undecoded.steps.length === 0,
      JSON.stringify(undecoded).slice(0, DETAIL_LIMIT),
    )
  })

  /** Loads the page of the id given and then the page that lands, with the short page's time and the short call's time; gives both replies and how long the call took. */
  const loadBeforeLanded = async (id, steps) => {
    let first
    let second
    const from = performance.now()
    await loadPages(
      context,
      {
        loads: [
          { id, url: `${origin}/${id}`, viewport, colorScheme: "light", steps },
          {
            id: "after",
            url: `${origin}/landed`,
            viewport,
            colorScheme: "light",
            steps: [{ kind: "evaluate", script: "() => document.title" }],
          },
        ],
        pageTimeoutMs: SHORT_PAGE_MS,
        budgetMs: SHORT_CALL_MS,
      },
      (pages) => {
        if (!pages.available) notRun(`the engine is ${pages.status}; run: ${pages.command}`)
        ;[first, second] = pages.loads
      },
    )
    return { first, second, ms: Math.round(performance.now() - from) }
  }
  // A call whose first page stays: how long such a call takes with nothing to wait for.
  const plain = await loadBeforeLanded("landed", [{ kind: "evaluate", script: "() => document.title" }])
  const checkNeverAnswered = (name, { first, second, ms }) =>
    check(
      name,
      first.outcome === "navigated" &&
        first.detail === `The page went on to ${origin}/never-answered while it was read.` &&
        first.steps.length === 0 &&
        second.outcome === "loaded" &&
        second.steps[0]?.ok &&
        second.steps[0].value === "landed" &&
        ms >= SHORT_PAGE_MS &&
        // The call takes longer than the plain one by most of the page's time, whatever the machine's speed.
        ms - plain.ms >= SHORT_PAGE_MS / 2 &&
        ms < SHORT_CALL_MS / 2,
      JSON.stringify({
        ms,
        plain: plain.ms,
        first: [first.outcome, first.detail, first.steps],
        second: [second.outcome, second.steps],
      }).slice(0, DETAIL_LIMIT),
    )
  checkNeverAnswered(
    "a page that goes at its first focus to an address that is never answered is navigated once that navigation has had the page's time and no sooner, no step of it is answered, and the load after it runs",
    await loadBeforeLanded("goes-at-focus", [
      { kind: "tab", max: 2, script: "() => ({ done: document.activeElement === document.body })" },
    ]),
  )
  checkNeverAnswered(
    "a page that goes at its first scroll, which the warm-up makes, to an address that is never answered is navigated once that navigation has had the page's time and no sooner, no step of it is answered, and the load after it runs",
    await loadBeforeLanded("goes-at-scroll", [{ kind: "evaluate", script: "() => document.title" }]),
  )
  const nowhereAtFocus = await loadBeforeLanded("goes-nowhere-at-focus", [
    { kind: "tab", max: 2, script: "() => ({ done: document.activeElement === document.body })" },
  ])
  check(
    "a page that goes at its first focus to an address that does not answer is a failed load that says so with the error and the address, no step of it is answered, and the load after it runs",
    nowhereAtFocus.first.outcome === "load_failed" &&
      nowhereAtFocus.first.detail?.startsWith("The page went on to an address that did not load: net::ERR_") === true &&
      nowhereAtFocus.first.detail.endsWith(` at ${origin}/no-answer`) &&
      nowhereAtFocus.first.status === 200 &&
      nowhereAtFocus.first.steps.length === 0 &&
      nowhereAtFocus.first.redirected_to === null &&
      !nowhereAtFocus.first.failed_requests.some((entry) => entry.url.endsWith("/no-answer")) &&
      nowhereAtFocus.second.outcome === "loaded" &&
      nowhereAtFocus.second.steps[0]?.ok &&
      nowhereAtFocus.second.steps[0].value === "landed",
    JSON.stringify({
      ms: nowhereAtFocus.ms,
      first: nowhereAtFocus.first,
      second: [nowhereAtFocus.second.outcome, nowhereAtFocus.second.steps],
    }).slice(0, DETAIL_LIMIT),
  )

  check("the server outside the rule was never reached", reached.length === 0, JSON.stringify(reached))
  check("no WebRTC packet arrived", packets.length === 0, `${packets.length} packets`)
  check("the scratch directory is gone", scratch !== undefined && !existsSync(scratch), String(scratch))
  const left = scratch === undefined ? undefined : browsersOf(scratch)
  if (left === undefined) console.log("skip   no browser process is left (pgrep is not available)")
  else check("no browser process is left", left === 0, `${left} processes`)

  const { printed, browser } = engineStatus(context.stateDir)
  check(
    "engine status names the browser's executable, a file that can be run",
    browser !== undefined && isExecutable(browser),
    printed.trim(),
  )

  let refusal
  try {
    await loadPages(
      context,
      { loads: [{ id: "outside", url: `http://${OUTSIDE}/`, viewport, colorScheme: "light" }] },
      () => {},
    )
  } catch (error) {
    refusal = error
  }
  check(
    "a URL outside the rule refuses the call before anything runs",
    refusal?.code === "forbidden" && refusal.details?.reason === "host_not_allowed",
    String(refusal),
  )
} finally {
  insideServer?.closeAllConnections()
  insideServer?.close()
  outsideServer.close()
  stun.close()
  rmSync(bundleDir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`${failures.length} failed.`)
  process.exit(EXIT_FAILED)
}
console.log("The engine loads pages and holds them to the rule.")
