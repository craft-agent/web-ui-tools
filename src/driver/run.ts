import { isAbsolute } from "node:path"
import { parseHostRule, type HostRule } from "../core/page/hosts"
import {
  DRIVER_PROTOCOL,
  replyText,
  type DriverLoadReply,
  type DriverReply,
  type DriverRequest,
} from "../core/page/protocol"
import { attempt } from "./failure"
import { launchBrowser, loadLibrary, type Browser, type Library } from "./library"
import { runLoad, timeUpReply, type LoadEnv } from "./load"
import { startFilterProxy, type FilterProxy } from "./proxy"

/** What a run takes from outside, so a test supplies its own. */
export type DriverDeps = {
  /** Loads the library from the engine's directory. */
  loadLibrary: (engineDir: string) => Library
  /** Starts the proxy that holds the browser to the rule. */
  startProxy: (rule: HostRule) => Promise<FilterProxy>
  /** The clock, in milliseconds. */
  now: () => number
}

const DEFAULT_DEPS: DriverDeps = { loadLibrary, startProxy: startFilterProxy, now: Date.now }

/** Refuses a path the request gave that is not absolute, naming the field. */
function requireAbsolute(field: "engine_dir" | "scratch_dir", path: string): void {
  if (!isAbsolute(path)) throw new Error(`${field} must be an absolute path.`)
}

/** Runs one request: the proxy, the browser, every load in order, and the reply. */
export async function runDriver(request: DriverRequest, deps: Partial<DriverDeps> = {}): Promise<DriverReply> {
  const used = { ...DEFAULT_DEPS, ...deps }
  const { now } = used
  const deadline = now() + request.deadline_ms
  requireAbsolute("engine_dir", request.engine_dir)
  requireAbsolute("scratch_dir", request.scratch_dir)
  const rule = parseHostRule(request.hosts)

  const proxy = await used.startProxy(rule)
  let started: Browser | undefined
  try {
    const browser = await launchBrowser(used.loadLibrary(request.engine_dir), proxy.port, request.sandbox)
    started = browser
    const env: LoadEnv = {
      browser,
      proxy,
      rule,
      scratchDir: request.scratch_dir,
      sources: request.sources ?? {},
      pageTimeoutMs: request.page_timeout_ms,
      now,
      deadline,
    }
    const loads: DriverLoadReply[] = []
    // One at a time: what the proxy refused is told to the load that was running.
    for (const load of request.loads) {
      loads.push(now() >= deadline ? timeUpReply(load.id) : await runLoad(env, load))
    }
    return { protocol: DRIVER_PROTOCOL, browser_version: replyText(browser.version()), loads }
  } finally {
    const open = started
    if (open !== undefined) await attempt(() => open.close())
    await proxy.close()
  }
}
