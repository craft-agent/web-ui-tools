/** What `check-capture.mjs` needs of a browser: one started as a process of its own, and a client on its DevTools socket. */
import { spawn } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { constants, tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

/** How the name of a profile directory begins. */
const PROFILE_PREFIX = "check-capture-"
/** What stands for the profile directory where the flags are shown: its name says nothing of a run. */
const PROFILE_SHOWN = "<a fresh profile>"
/** The flags of every start that come first: no window, and a port the browser picks. */
const FIRST_FLAGS = ["--headless", "--remote-debugging-port=0"]
/** The flags that keep a fresh profile quiet: no first run, no question, no keychain, no request of the browser's own. */
const QUIET_FLAGS = [
  "--no-first-run",
  "--no-default-browser-check",
  "--use-mock-keychain",
  "--disable-background-networking",
]
/**
 * The rule under which no name of a host resolves, so that the browser looks nothing up. An address written as
 * numbers is no name, and the rule does not stop it: what a page asked for is shown by the ledger of its requests.
 */
const HOST_RULE = "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"
/** The page the browser starts on. */
const BLANK = "about:blank"
/** The file of the profile the browser writes its port to, and under it the path of its socket. */
const PORT_FILE = "DevToolsActivePort"
/** How long the browser has to write that file. */
const START_LIMIT_MS = 20_000
/** The wait between two looks at that file. */
const PORT_POLL_MS = 25
/** How many lines of the browser's standard error a failed start tells. */
const ERROR_LINES = 8
/** How many characters of the browser's standard error are kept. */
const ERROR_KEPT = 20_000
/** What a failed start tells when the browser wrote nothing to its standard error. */
const SILENT = "the browser exited and said nothing"
/** How long one call to the browser may take. */
const CALL_LIMIT_MS = 10_000
/** How a profile is removed: the browser's helpers let go of it a moment after they are killed. */
const REMOVAL = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }
/** The signals that end the check from outside; each is turned into an exit, so that the exit handler runs. */
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"]
/** What a process ended by a signal exits with, above the signal's number. */
const SIGNAL_EXIT = 128

/** The browsers that run, each `{ child, profile }`. */
const running = new Set()

/** Kills a browser with its helpers: it leads a process group of its own, and they are in it. */
function kill({ child }) {
  if (child.pid === undefined) return
  try {
    process.kill(-child.pid, "SIGKILL")
  } catch {
    // The group is gone already.
  }
}

process.on("exit", () => {
  for (const browser of running) {
    kill(browser)
    rmSync(browser.profile, REMOVAL)
  }
})
for (const signal of SIGNALS) process.on(signal, () => process.exit(SIGNAL_EXIT + constants.signals[signal]))

/** The last lines of a text that are not empty. */
function lastLines(text) {
  const lines = text.split("\n").filter((line) => line.trim() !== "")
  return lines.slice(-ERROR_LINES).join("\n")
}

/**
 * Starts a browser as a process of its own, headless, on a fresh profile and a port it picks, with the flags given
 * after the ones every start has. It gives `{ pid, flags, endpoint, version, stop }`: `flags` is what it was
 * started with, the profile shown as `<a fresh profile>`; `endpoint` is the address of its DevTools socket;
 * `version` is for the caller to fill once it has asked; `stop()` kills it, waits for its exit and removes the
 * profile, and may be called twice. A browser that exits before it gives its port rejects with the last lines of
 * its standard error.
 */
export async function startBrowser(executable, flags = []) {
  const profile = await mkdtemp(join(tmpdir(), PROFILE_PREFIX))
  const startedWith = (directory) => [
    ...FIRST_FLAGS,
    `--user-data-dir=${directory}`,
    ...QUIET_FLAGS,
    HOST_RULE,
    ...flags,
    BLANK,
  ]
  const child = spawn(executable, startedWith(profile), { detached: true, stdio: ["ignore", "ignore", "pipe"] })
  const browser = { child, profile }
  running.add(browser)
  let said = ""
  child.stderr.setEncoding("utf8").on("data", (text) => {
    said = (said + text).slice(-ERROR_KEPT)
  })
  // A browser that could not be spawned raises an error and may raise nothing else.
  const ended = (event) => new Promise((done) => child.once(event, done).once("error", done))
  child.once("error", (error) => {
    said = error.message
  })
  const exited = ended("exit")
  let closed = false
  ended("close").then(() => {
    closed = true
  })
  let stopped
  const stop = () =>
    (stopped ??= (async () => {
      kill(browser)
      await exited
      running.delete(browser)
      await rm(profile, REMOVAL)
    })())

  const deadline = Date.now() + START_LIMIT_MS
  for (;;) {
    const file = await readFile(join(profile, PORT_FILE), "utf8").catch(() => "")
    const [port, path = ""] = file.split("\n")
    if (path.trim() !== "") {
      const endpoint = `ws://127.0.0.1:${port.trim()}${path.trim()}`
      return { pid: child.pid, flags: startedWith(PROFILE_SHOWN), endpoint, version: undefined, stop }
    }
    const late = Date.now() > deadline
    if (closed || late) {
      await stop()
      throw new Error(closed ? lastLines(said) || SILENT : `the browser gave no port in ${START_LIMIT_MS / 1000} s`)
    }
    await delay(PORT_POLL_MS)
  }
}

/**
 * Connects to a DevTools socket and gives a client. `send(method, params, session)` gives a promise of the result;
 * it rejects with the protocol's message, and with one that names the method when no answer comes in time.
 * `on(method, handler)` hands every event of that name to the handler, as its `params` and its session id, and
 * gives a function that takes the handler off again. `close()` closes the socket.
 */
export async function connect(endpoint) {
  const socket = new WebSocket(endpoint)
  await new Promise((opened, failed) => {
    socket.addEventListener("open", opened, { once: true })
    socket.addEventListener("error", () => failed(new Error(`no DevTools socket answers at ${endpoint}`)), {
      once: true,
    })
  })
  const calls = new Map()
  const handlers = new Map()
  let last = 0
  socket.addEventListener("message", ({ data }) => {
    const { id, method, params, sessionId, result, error } = JSON.parse(data)
    if (id === undefined) {
      for (const handler of [...(handlers.get(method) ?? [])]) handler(params, sessionId)
      return
    }
    const call = calls.get(id)
    if (call === undefined) return
    calls.delete(id)
    clearTimeout(call.timer)
    if (error === undefined) call.resolve(result)
    else call.reject(new Error(error.message))
  })
  socket.addEventListener("close", () => {
    for (const { method, reject, timer } of calls.values()) {
      clearTimeout(timer)
      reject(new Error(`the browser's socket closed before ${method} was answered`))
    }
    calls.clear()
  })
  return {
    send(method, params = {}, session) {
      return new Promise((resolve, reject) => {
        const id = (last += 1)
        socket.send(JSON.stringify({ id, method, params, ...(session === undefined ? {} : { sessionId: session }) }))
        const timer = setTimeout(() => {
          calls.delete(id)
          reject(new Error(`${method} was not answered in ${CALL_LIMIT_MS / 1000} s`))
        }, CALL_LIMIT_MS)
        calls.set(id, { method, resolve, reject, timer })
      })
    },
    on(method, handler) {
      const list = handlers.get(method) ?? handlers.set(method, new Set()).get(method)
      list.add(handler)
      return () => list.delete(handler)
    },
    close() {
      socket.close()
    },
  }
}
