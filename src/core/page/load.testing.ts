import type { Buffer } from "node:buffer"
import { chmod, mkdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { tempDir, writeReadyEngine } from "../engine/engine.testing"
import { enginePaths, type EngineRecord } from "../engine/state"
import { ToolError } from "../errors"
import type { ToolContext } from "../tool"
import type { PageLoad, PagesRequest } from "./load"
import { DRIVER_PROTOCOL, type DriverLoadReply, type DriverReply, type DriverRequest } from "./protocol"

/** The command line's name the loader's context carries. */
export const TEST_CLI = "demo-cli"
/** The browser version the fake driver reports. */
export const FAKE_BROWSER_VERSION = "1.2.3.4"

/** The variables a shell adds to its own environment, which no caller passed. */
const SHELL_ADDED = new Set(["PWD", "OLDPWD", "SHLVL", "_"])
/** What a reply holds in the place of the directory the fake driver host was given as its scratch directory. */
export const SCRATCH = "{{scratch}}"
/** How often and how long a test waits for the fake driver to have been started. */
const POLL_MS = 10
const POLL_LIMIT_MS = 5_000

/**
 * The fake driver host, in the place of the Node the engine's record names: it ignores the driver's path it is given,
 * records its arguments, working directory, environment and standard input beside itself, counts the call last, and
 * then hangs, fails or prints the reply, as the control files beside it say. It leaves a file in its own TMPDIR, and
 * copies the files and links a test left in its `files` directory there; the reply's `SCRATCH` is replaced by TMPDIR.
 */
const FAKE_HOST_SCRIPT = `#!/bin/sh
dir=$(dirname "$0")
printf '%s\\n' "$@" > "$dir/args"
pwd -P > "$dir/cwd"
env > "$dir/env"
cat > "$dir/stdin"
: > "$TMPDIR/screenshot.png"
if [ -d "$dir/files" ]; then cp -RP "$dir/files/." "$TMPDIR/"; fi
echo call >> "$dir/calls"
if [ -f "$dir/hang" ]; then exec sleep 30; fi
if [ -f "$dir/exit-code" ]; then cat "$dir/stderr" >&2; exit "$(cat "$dir/exit-code")"; fi
sed "s|${SCRATCH}|$TMPDIR|g" "$dir/reply"
`

/** What a test can tell the fake driver host, and read of what it was called with. */
export type DriverHost = {
  /** The Node executable the engine's record names: the host itself. */
  node: string
  /** What the host prints: the text as given, or a value as JSON. */
  reply(value: unknown): Promise<void>
  /** Makes the host print a line on standard error and exit with the code. */
  fail(code: number, line: string): Promise<void>
  /** Makes the host leave a file of that name and content in its scratch directory. */
  leave(name: string, content: string | Buffer): Promise<void>
  /** Makes the host leave a link of that name to `target` in its scratch directory. */
  leaveLink(name: string, target: string): Promise<void>
  /** Makes the host run on until it is stopped. */
  hang(): Promise<void>
  /** How many times the host was started. */
  calls(): Promise<number>
  /** Resolves once the host was started and has recorded its call. */
  started(): Promise<void>
  args(): Promise<string[]>
  cwd(): Promise<string>
  env(): Promise<Record<string, string>>
  /** The request the host read on standard input. */
  request(): Promise<DriverRequest>
}

/** A context for the loader, the engine behind it and the fake driver host the engine runs. */
export type LoaderSetup = {
  ctx: ToolContext
  stateDir: string
  ownDir: string
  record: EngineRecord
  host: DriverHost
}

async function readLines(path: string): Promise<string[]> {
  return (await readFile(path, "utf8")).split("\n").slice(0, -1)
}

function parseEnvironment(lines: string[]): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of lines) {
    const name = line.slice(0, line.indexOf("="))
    if (name !== "" && !SHELL_ADDED.has(name)) env[name] = line.slice(name.length + 1)
  }
  return env
}

function driverHost(node: string): DriverHost {
  const dir = dirname(node)
  const control = (name: string, text: string) => writeFile(join(dir, name), text)
  const calls = async () => {
    try {
      return (await readLines(join(dir, "calls"))).length
    } catch {
      return 0
    }
  }
  return {
    node,
    reply: (value) => control("reply", typeof value === "string" ? value : JSON.stringify(value)),
    fail: async (code, line) => {
      await control("exit-code", String(code))
      await control("stderr", `${line}\n`)
    },
    leave: async (name, content) => {
      await mkdir(join(dir, "files"), { recursive: true })
      await writeFile(join(dir, "files", name), content)
    },
    leaveLink: async (name, target) => {
      await mkdir(join(dir, "files"), { recursive: true })
      await symlink(target, join(dir, "files", name))
    },
    hang: () => control("hang", ""),
    calls,
    async started() {
      for (let waited = 0; waited < POLL_LIMIT_MS; waited += POLL_MS) {
        if ((await calls()) > 0) return
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      }
      throw new Error("The fake driver host was never started.")
    },
    args: () => readLines(join(dir, "args")),
    cwd: async () => (await readFile(join(dir, "cwd"), "utf8")).trim(),
    env: async () => parseEnvironment(await readLines(join(dir, "env"))),
    request: async () => JSON.parse(await readFile(join(dir, "stdin"), "utf8")),
  }
}

/** The environment a call's runtime holds: what a program needs to be found, and a variable it must never get. */
export const TEST_ENV = { PATH: "/usr/bin:/bin", HOME: "/home/test", SECRET_TOKEN: "leaks" }

/** A ready engine whose Node is the fake driver host, an own directory with an empty `dist/driver.js`, and a context over both. */
export async function loaderSetup(options: ToolContext["options"] = undefined): Promise<LoaderSetup> {
  const stateDir = await tempDir()
  const record = await writeReadyEngine(stateDir)
  await writeFile(record.node, FAKE_HOST_SCRIPT)
  await chmod(record.node, 0o755)
  const host = driverHost(record.node)
  await host.reply({})

  const ownDir = await tempDir()
  await mkdir(join(ownDir, "dist"))
  await writeFile(join(ownDir, "dist", "driver.js"), "")

  const ctx = {
    cwd: ownDir,
    ownDir,
    stateDir,
    ...(options !== undefined && { options }),
    runtime: { cli: TEST_CLI, env: TEST_ENV },
  }
  return { ctx, stateDir, ownDir, record, host }
}

/** Changes the engine's record on disk: the engine then differs from what this release needs, by whatever the change touches. */
export async function editRecord(setup: LoaderSetup, change: Partial<EngineRecord>): Promise<void> {
  const path = enginePaths(setup.stateDir).record
  await writeFile(path, JSON.stringify({ ...setup.record, ...change }))
}

/** Makes the engine missing: no record. */
export async function removeRecord(setup: LoaderSetup): Promise<void> {
  await rm(enginePaths(setup.stateDir).record)
}

/** A load of a page on the local machine, which a request holds as it is. */
export function pageLoad(id: string, url = "http://localhost:3000/"): PageLoad {
  return { id, url, viewport: { width: 1280, height: 800 }, colorScheme: "light" }
}

/** A request of `count` loads of the local machine, with the ids `page-0`, `page-1`…. */
export function pagesRequest(count = 1): PagesRequest {
  return { loads: Array.from({ length: count }, (_, index) => pageLoad(`page-${index}`)) }
}

/** What the driver says of a load that went well. */
export function loadedReply(id: string): DriverLoadReply {
  return {
    id,
    outcome: "loaded",
    status: 200,
    final_url: "http://localhost:3000/",
    redirects: [],
    redirected_to: null,
    went_on_statuses: [],
    ready: { selector: null, quiet: true, warmed: true },
    console: [],
    page_errors: [],
    http_failures: [],
    failed_requests: [],
    blocked: [],
    dismissed: { dialogs: 0, downloads: 0, popups: 0 },
    steps: [],
    cut: {},
  }
}

/** A valid reply to a request: one load that went well for each of its loads, in order. */
export function replyFor(request: PagesRequest): DriverReply {
  return {
    protocol: DRIVER_PROTOCOL,
    browser_version: FAKE_BROWSER_VERSION,
    loads: request.loads.map((load) => loadedReply(load.id)),
  }
}

/** Whether something exists at the path. */
export function pathExists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  )
}

/** The error a promise rejects with, which must be a ToolError. */
export async function toolError(promise: Promise<unknown>): Promise<ToolError> {
  const outcome = await promise.then(
    () => new Error("The promise resolved; a ToolError was expected."),
    (reason: unknown) => reason,
  )
  if (!(outcome instanceof ToolError)) throw outcome
  return outcome
}
