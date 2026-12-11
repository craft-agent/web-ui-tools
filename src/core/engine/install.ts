import { randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { access, copyFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import { ToolError, isToolError } from "../errors"
import type { ExecResult } from "../exec"
import { NETWORK_PASS, exitFailure, run, type RunOptions } from "../runner"
import {
  BROWSER_NAME,
  BROWSER_REVISION,
  BROWSER_VERSION,
  ENGINE_PLATFORMS,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
} from "./pin"
import { ensurePrivateDir } from "./private-dir"
import { NO_BROWSER_SANDBOX_OPTION, isSandboxFailure } from "./sandbox"
import {
  LOCK_FILE,
  MANIFEST_FILE,
  RECORD_VERSION,
  RULES_SCRIPT_FILE,
  currentPlatform,
  enginePaths,
  isBrowserInstalled,
  isExecutableFile,
  isObject,
  isReadableFile,
  readEngineState,
  readJsonObject,
  readLibraryVersion,
  readRulesVersion,
  stateRoot,
  stringOrNull,
  type EnginePaths,
  type EnginePlatform,
  type EngineRecord,
  type EngineState,
} from "./state"

/** What `installEngine` needs. */
export type InstallOptions = {
  stateDir: string
  /** The package's own directory that holds the pin: `package.json` and `package-lock.json`. */
  pinDir: string
  /** The Node executable to run the library's installer under, and later the driver: an absolute path. */
  node: string
  /** The environment the runner reads the passed-through variables from. */
  env: Readonly<Record<string, string | undefined>>
  /** Whether the browser's start runs it in Chromium's sandbox: the tools' setting, so the install learns what they will meet. */
  sandbox: boolean
  /** The machine to install for; `currentPlatform()` when left out. */
  platform?: EnginePlatform
  signal?: AbortSignal
  /** Told what the install is about to do, one line at a time. */
  progress?: (message: string) => void
}

/** What a program is called in messages and how it is run, beside what every program gets. */
type Program = Pick<RunOptions, "cwd" | "pass" | "set" | "timeoutMs"> & { name: string }

const NPM = "npm"
const INSTALLER = "The browser installer"
const BROWSER = "The browser"
/** How long `npm --version` may take. */
const NPM_VERSION_TIMEOUT_MS = 15_000
/** How long `npm ci` may take to fetch and unpack the library. */
const LIBRARY_TIMEOUT_MS = 5 * 60_000
/** How long the library's installer may take to download the browser. */
const BROWSER_DOWNLOAD_TIMEOUT_MS = 15 * 60_000
/** How long the browser may take to start once. */
const BROWSER_START_TIMEOUT_MS = 60_000
/** What `npm ci` is told: the lockfile alone decides, no script runs, and nothing is audited or advertised. */
const NPM_CI_ARGS = ["ci", "--ignore-scripts", "--no-audit", "--no-fund"] as const
/** The mode of the record, which names a path of the machine. */
const RECORD_MODE = 0o600
/** Said after a browser that would not start, since a missing system library is the usual cause. */
const START_HINT =
  "If a system library is missing, the browser's message names it; install it with the system's package manager."
/** A line of the library's log that carries what the browser wrote to its standard error. */
const BROWSER_ERROR_LINE = /^\[pid=\d+\]\[err\] /
/** The executable's path, which the browser puts before a message of its own. */
const EXECUTABLE_PREFIX = /^\/\S*: /
/** How the library's error begins when the browser would not start. */
const LAUNCH_ERROR_PREFIX = "browserType.launch:"
/** What the start script is told in `process.argv[2]`: start the browser in its sandbox, or without it. */
const START_SANDBOX = "sandbox"
const START_NO_SANDBOX = "no-sandbox"
/** Said when the browser could not set up its sandbox: what a person does about it. */
const SANDBOX_HINT = `The browser could not set up its sandbox. Run the install as a user who is not root, and where the system restricts user namespaces (on Ubuntu 23.10 and later, kernel.apparmor_restrict_unprivileged_userns) lift the restriction; or turn on the ${NO_BROWSER_SANDBOX_OPTION} setting, for the install and for the tools alike, which starts it without one.`
/**
 * Starts the browser once and prints its version. The engine's directory
 * arrives as `process.argv[1]`, and `process.argv[2]` is `sandbox` or
 * `no-sandbox`. Every host name resolves to nothing, so the start loads no
 * page and reaches no host.
 */
const START_SCRIPT = `import { createRequire } from "node:module"
import { join } from "node:path"
const { chromium } = createRequire(join(process.argv[1], "package.json"))("playwright-core")
const browser = await chromium.launch({ headless: true, chromiumSandbox: process.argv[2] === "${START_SANDBOX}", args: ["--host-resolver-rules=MAP * ~NOTFOUND"] })
try {
  process.stdout.write(JSON.stringify({ version: browser.version() }))
} finally {
  await browser.close()
}
`

function requireSupportedPlatform({ os, arch, glibc }: EnginePlatform): void {
  if (ENGINE_PLATFORMS.includes(`${os}-${arch}`) && !(os === "linux" && glibc === false)) return
  throw new ToolError(
    "not_found",
    `The engine has no browser build for ${os}-${arch}${glibc === false ? " without glibc" : ""}. The builds are for macOS and for Linux with glibc, on arm64 and x64.`,
    { details: { os, arch } },
  )
}

async function requireReadableFile(path: string): Promise<void> {
  try {
    if ((await stat(path)).isFile()) {
      await access(path, constants.R_OK)
      return
    }
  } catch {
    // Reported below, the same way as a directory.
  }
  throw new ToolError("internal_error", `The engine's pinned file is missing from the package: ${path}.`)
}

async function requireArguments(options: InstallOptions): Promise<void> {
  if (!isAbsolute(options.node) || !(await isExecutableFile(options.node))) {
    throw new ToolError(
      "invalid_argument",
      `The Node executable must be an absolute path to a file that can be run: "${options.node}".`,
    )
  }
  await requireReadableFile(join(options.pinDir, MANIFEST_FILE))
  await requireReadableFile(join(options.pinDir, LOCK_FILE))
}

function runProgram(argv: readonly string[], options: InstallOptions, program: Program): Promise<ExecResult> {
  return run(argv, { ...program, env: options.env, signal: options.signal })
}

async function runChecked(argv: readonly string[], options: InstallOptions, program: Program): Promise<void> {
  const result = await runProgram(argv, options, program)
  if (result.code !== 0) throw exitFailure(result, program.name)
}

async function requireNpm(options: InstallOptions): Promise<void> {
  try {
    await runChecked([NPM, "--version"], options, { name: NPM, timeoutMs: NPM_VERSION_TIMEOUT_MS })
  } catch (error) {
    if (isToolError(error) && error.code === "not_found") {
      throw new ToolError(
        "not_found",
        "npm was not found on PATH. It comes with Node.js; install it and run the command again.",
        { cause: error, details: { program: NPM } },
      )
    }
    throw error
  }
}

async function replaceWithCopy(from: string, to: string): Promise<void> {
  await rm(to, { force: true })
  await copyFile(from, to)
}

async function installLibrary(options: InstallOptions, paths: EnginePaths): Promise<void> {
  await replaceWithCopy(join(options.pinDir, MANIFEST_FILE), paths.manifest)
  await replaceWithCopy(join(options.pinDir, LOCK_FILE), paths.lock)
  await runChecked([NPM, ...NPM_CI_ARGS], options, {
    name: NPM,
    cwd: paths.dir,
    pass: NETWORK_PASS,
    timeoutMs: LIBRARY_TIMEOUT_MS,
  })
}

/** The browser's revision and version as the installed library names them, null where it does not. */
async function readBrowserBuild(paths: EnginePaths): Promise<{ revision: string | null; version: string | null }> {
  const browsers = (await readJsonObject(join(paths.library, "browsers.json")))?.browsers
  const build = Array.isArray(browsers)
    ? browsers.find((entry: unknown) => isObject(entry) && entry.name === BROWSER_NAME)
    : undefined
  if (!isObject(build)) return { revision: null, version: null }
  return { revision: stringOrNull(build.revision), version: stringOrNull(build.browserVersion) }
}

async function requirePinnedLibrary(paths: EnginePaths): Promise<void> {
  const library_version = await readLibraryVersion(paths)
  const { revision: browser_revision, version: browser_version } = await readBrowserBuild(paths)
  if (
    library_version === LIBRARY_VERSION &&
    browser_revision === BROWSER_REVISION &&
    browser_version === BROWSER_VERSION
  ) {
    return
  }
  const named = (library: string | null, revision: string | null, version: string | null) =>
    `${LIBRARY_NAME} ${library ?? "none"} with ${BROWSER_NAME} ${version ?? "none"} (revision ${revision ?? "none"})`
  throw new ToolError(
    "upstream_error",
    `The installed library is not the one this release pins: found ${named(library_version, browser_revision, browser_version)}, pinned ${named(LIBRARY_VERSION, BROWSER_REVISION, BROWSER_VERSION)}.`,
    {
      details: {
        found: { library_version, browser_revision, browser_version },
        pinned: {
          library_version: LIBRARY_VERSION,
          browser_revision: BROWSER_REVISION,
          browser_version: BROWSER_VERSION,
        },
      },
    },
  )
}

async function requirePinnedRules(paths: EnginePaths): Promise<void> {
  const rules_version = await readRulesVersion(paths)
  if (rules_version !== RULES_VERSION) {
    throw new ToolError(
      "upstream_error",
      `The installed accessibility rules are not the ones this release pins: found ${RULES_NAME} ${rules_version ?? "none"}, pinned ${RULES_NAME} ${RULES_VERSION}.`,
      { details: { found: { rules_version }, pinned: { rules_version: RULES_VERSION } } },
    )
  }
  if (!(await isReadableFile(paths.rulesScript))) {
    throw new ToolError(
      "upstream_error",
      `The installed accessibility rules hold no script to run: ${RULES_SCRIPT_FILE} is missing.`,
    )
  }
}

async function installBrowser(options: InstallOptions, paths: EnginePaths): Promise<void> {
  await runChecked([options.node, join(paths.library, "cli.js"), "install", "--no-progress", BROWSER_NAME], options, {
    name: INSTALLER,
    cwd: paths.dir,
    pass: NETWORK_PASS,
    set: { PLAYWRIGHT_BROWSERS_PATH: paths.browsers },
    timeoutMs: BROWSER_DOWNLOAD_TIMEOUT_MS,
  })
  if (!(await isBrowserInstalled(paths))) {
    throw new ToolError(
      "upstream_error",
      `${INSTALLER} finished without installing the pinned build (${BROWSER_NAME} ${BROWSER_REVISION}).`,
    )
  }
}

/** The version the browser reports in the start script's output, or null when it reported none. */
function startedVersion(stdout: string): string | null {
  try {
    const output: unknown = JSON.parse(stdout)
    return isObject(output) ? stringOrNull(output.version) : null
  } catch {
    return null
  }
}

/**
 * The line of a failed start's standard error that says why: the browser's own first error line, without the
 * executable's path, else the first line of the library's error. Node's report of the uncaught error ends with its
 * version, which says nothing of the cause.
 */
function startFailureLine(stderr: string): string | undefined {
  const lines = stderr.split(/\r?\n/).map((line) => line.trim())
  const own = lines.find((line) => BROWSER_ERROR_LINE.test(line))
  if (own !== undefined) return own.replace(BROWSER_ERROR_LINE, "").replace(EXECUTABLE_PREFIX, "")
  return lines.find((line) => line.startsWith(LAUNCH_ERROR_PREFIX))
}

async function startBrowserOnce(options: InstallOptions, paths: EnginePaths): Promise<void> {
  const sandbox = options.sandbox ? START_SANDBOX : START_NO_SANDBOX
  const argv = [options.node, "--input-type=module", "-e", START_SCRIPT, paths.dir, sandbox]
  const result = await runProgram(argv, options, {
    name: BROWSER,
    cwd: paths.dir,
    set: { PLAYWRIGHT_BROWSERS_PATH: paths.browsers },
    timeoutMs: BROWSER_START_TIMEOUT_MS,
  })
  if (result.code !== 0) {
    const cause = startFailureLine(result.stderr)
    const failure = exitFailure(cause === undefined ? result : { ...result, stderr: cause }, BROWSER)
    if (isSandboxFailure(result.stderr)) {
      throw new ToolError("upstream_error", SANDBOX_HINT, { details: failure.details })
    }
    const sentence = failure.message.endsWith(".") ? failure.message : `${failure.message}.`
    throw new ToolError("upstream_error", `${sentence} ${START_HINT}`, { details: failure.details })
  }
  const version = startedVersion(result.stdout)
  if (version === null) {
    throw new ToolError("upstream_error", `${BROWSER} started but did not report its version.`)
  }
  if (version !== BROWSER_VERSION) {
    throw new ToolError(
      "upstream_error",
      `${BROWSER} reports version ${version}, but this release pins ${BROWSER_VERSION}.`,
      { details: { found: { browser_version: version }, pinned: { browser_version: BROWSER_VERSION } } },
    )
  }
}

async function writeRecord(paths: EnginePaths, record: EngineRecord): Promise<void> {
  const temporary = join(paths.dir, `${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: RECORD_MODE, flag: "wx" })
    await rename(temporary, paths.record)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

function notReady(state: EngineState): ToolError {
  const reason = state.reason === undefined ? "" : `, ${state.reason}`
  return new ToolError(
    "upstream_error",
    `The engine is not ready after the install (${state.status}${reason}); it is not the one this release pins on this machine.`,
    {
      details: {
        status: state.status,
        reason: state.reason ?? null,
        library_version: state.library_version,
        rules_version: state.rules_version,
        browser_revision: state.browser_revision,
        browser_version: state.browser_version,
        node: state.node,
      },
    },
  )
}

/**
 * Installs the engine a release pins under `<state root>/engine`: the library
 * and the accessibility rules from the pinned lockfile with `npm ci`, running
 * no script, and checks both are the pinned versions, then the browser
 * with the library's own installer, then starts the browser once. The record
 * is written last and removed first, so an install that stops reads as
 * `missing`. Returns the state, which is `ready`.
 */
export async function installEngine(options: InstallOptions): Promise<EngineState> {
  const platform = options.platform ?? currentPlatform()
  requireSupportedPlatform(platform)
  const paths = enginePaths(options.stateDir)
  await requireArguments(options)
  await requireNpm(options)

  await ensurePrivateDir(stateRoot(options.stateDir))
  await ensurePrivateDir(paths.dir)
  await rm(paths.record, { force: true })

  options.progress?.(
    `Installing ${LIBRARY_NAME} ${LIBRARY_VERSION} and ${RULES_NAME} ${RULES_VERSION} from the pinned lockfile…`,
  )
  await installLibrary(options, paths)
  await requirePinnedLibrary(paths)
  await requirePinnedRules(paths)

  options.progress?.(`Installing Chromium headless shell ${BROWSER_VERSION}…`)
  await installBrowser(options, paths)

  options.progress?.("Starting the browser once…")
  await startBrowserOnce(options, paths)

  await writeRecord(paths, {
    record_version: RECORD_VERSION,
    library: { name: LIBRARY_NAME, version: LIBRARY_VERSION },
    rules: { name: RULES_NAME, version: RULES_VERSION },
    browser: { name: BROWSER_NAME, revision: BROWSER_REVISION, version: BROWSER_VERSION },
    node: options.node,
    os: platform.os,
    arch: platform.arch,
  })

  const state = await readEngineState(options.stateDir, platform)
  if (state.status !== "ready") throw notReady(state)
  return state
}
