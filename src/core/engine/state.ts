import { constants, type Dirent } from "node:fs"
import { access, readFile, readdir, stat } from "node:fs/promises"
import { arch as osArch, platform as osPlatform } from "node:os"
import { isAbsolute, join, resolve } from "node:path"
import { ToolError } from "../errors"
import {
  BROWSER_NAME,
  BROWSER_REVISION,
  BROWSER_VERSION,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
} from "./pin"

/** The manifest the library's installer reads, in the package and in the engine's directory alike. */
export const MANIFEST_FILE = "package.json"
/** The lockfile `npm ci` reads, in the package and in the engine's directory alike. */
export const LOCK_FILE = "package-lock.json"
/** The version of the record's shape; a record of another version reads as a mismatch. */
export const RECORD_VERSION = 2
/** The record of the install, in the engine's directory. */
const RECORD_FILE = "engine.json"
/** The file of the installed rules that the page check reads: the rules in one script. */
export const RULES_SCRIPT_FILE = "axe.min.js"
/** The directory the library's installer puts the build in, in its own naming of the browser. */
const BROWSER_DIR_PREFIX = "chromium_headless_shell"
/** The empty file the library's installer writes into a browser's directory when its download is whole. */
const INSTALLATION_MARKER = "INSTALLATION_COMPLETE"
/**
 * The name the library's builds give the browser's executable, on every
 * platform: each keeps it one directory down, in a directory named for the
 * platform, as in `chrome-headless-shell-mac-arm64/chrome-headless-shell`.
 */
const BROWSER_EXECUTABLE = "chrome-headless-shell"

/** Where each part of an installed engine lives. */
export type EnginePaths = {
  /** The engine's directory, `<state root>/engine`. */
  dir: string
  /** The copies of the package's manifest and lockfile that `npm ci` reads. */
  manifest: string
  lock: string
  /** The installed library. */
  library: string
  /** The installed accessibility rules. */
  rules: string
  /** The one file of the rules that the page check reads. */
  rulesScript: string
  /** Where the library's installer puts browsers, and where it looks for them. */
  browsers: string
  /** The pinned build of the browser. */
  browser: string
  /** The record of the install, written last. */
  record: string
}

/** The machine an engine is installed on or asked for. */
export type EnginePlatform = {
  os: string
  arch: string
  /** On Linux, whether the C library is glibc. */
  glibc?: boolean
}

/** What `engine.json` holds. */
export type EngineRecord = {
  record_version: typeof RECORD_VERSION
  library: { name: string; version: string }
  rules: { name: string; version: string }
  browser: { name: string; revision: string; version: string }
  /** The Node executable the install ran under, which the driver runs under: an absolute path. */
  node: string
  os: string
  arch: string
}

/** What `readEngineState` found: whether the engine is usable and, when it is not, which part differs. */
export type EngineState = {
  status: "missing" | "mismatch" | "ready"
  /** The engine's directory. */
  dir: string
  /** Which part differs from what this release needs; only with `mismatch`. */
  reason?: "record" | "library" | "rules" | "browser" | "platform" | "node"
  /** What was found, each null when it could not be read. */
  library_version: string | null
  rules_version: string | null
  browser_revision: string | null
  browser_version: string | null
  node: string | null
}

/** A parsed JSON object whose members are not yet checked. */
export type JsonObject = Record<string, unknown>

/** Validates and normalizes the state directory without reading it. */
export function stateRoot(stateDir: string): string {
  if (!isAbsolute(stateDir)) throw new ToolError("invalid_argument", "State directory must be absolute.")
  return resolve(stateDir)
}

/** Where the engine lives under `stateDir`. */
export function enginePaths(stateDir: string): EnginePaths {
  const dir = join(stateRoot(stateDir), "engine")
  const browsers = join(dir, "browsers")
  const rules = join(dir, "node_modules", RULES_NAME)
  return {
    dir,
    manifest: join(dir, MANIFEST_FILE),
    lock: join(dir, LOCK_FILE),
    library: join(dir, "node_modules", LIBRARY_NAME),
    rules,
    rulesScript: join(rules, RULES_SCRIPT_FILE),
    browsers,
    browser: join(browsers, `${BROWSER_DIR_PREFIX}-${BROWSER_REVISION}`),
    record: join(dir, RECORD_FILE),
  }
}

/** This machine, from `node:os`; `glibc` is left out. */
export function currentPlatform(): EnginePlatform {
  return { os: osPlatform(), arch: osArch() }
}

/** Whether a value is a plain JSON object: not null and not an array. */
export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The string a value is, else null. */
export function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

/** Whether `path` is a regular file this process may execute; a symlink is followed. */
export async function isExecutableFile(path: string): Promise<boolean> {
  try {
    if (!(await stat(path)).isFile()) return false
    await access(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Whether `path` is a regular file this process may read; a symlink is followed. */
export async function isReadableFile(path: string): Promise<boolean> {
  try {
    if (!(await stat(path)).isFile()) return false
    await access(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}

/** The JSON object a file holds, or undefined when it is unreadable, not JSON or not an object. */
export async function readJsonObject(path: string): Promise<JsonObject | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(path, "utf8"))
    return isObject(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** The version in the installed library's `package.json`, or null when it cannot be read. */
export async function readLibraryVersion(paths: EnginePaths): Promise<string | null> {
  return stringOrNull((await readJsonObject(join(paths.library, MANIFEST_FILE)))?.version)
}

/** The version in the installed rules' `package.json`, or null when it cannot be read. */
export async function readRulesVersion(paths: EnginePaths): Promise<string | null> {
  return stringOrNull((await readJsonObject(join(paths.rules, MANIFEST_FILE)))?.version)
}

/** Whether the library's installer finished the pinned build of the browser. */
export async function isBrowserInstalled(paths: EnginePaths): Promise<boolean> {
  try {
    await stat(join(paths.browser, INSTALLATION_MARKER))
    return true
  } catch {
    return false
  }
}

function isEngineRecord(value: JsonObject): value is EngineRecord {
  const { library, rules, browser } = value
  return (
    value.record_version === RECORD_VERSION &&
    isObject(library) &&
    typeof library.name === "string" &&
    typeof library.version === "string" &&
    isObject(rules) &&
    typeof rules.name === "string" &&
    typeof rules.version === "string" &&
    isObject(browser) &&
    typeof browser.name === "string" &&
    typeof browser.revision === "string" &&
    typeof browser.version === "string" &&
    typeof value.node === "string" &&
    typeof value.os === "string" &&
    typeof value.arch === "string"
  )
}

function recordMatchesLibrary(record: EngineRecord): boolean {
  return record.library.name === LIBRARY_NAME && record.library.version === LIBRARY_VERSION
}

function recordMatchesRules(record: EngineRecord): boolean {
  return record.rules.name === RULES_NAME && record.rules.version === RULES_VERSION
}

function recordMatchesBrowser(record: EngineRecord): boolean {
  const { name, revision, version } = record.browser
  return name === BROWSER_NAME && revision === BROWSER_REVISION && version === BROWSER_VERSION
}

/**
 * Reads what is installed from files alone and runs nothing. No record is
 * `missing`; a record that is unusable, or names anything but what this release
 * pins or this machine has, is `mismatch` with the first part that differs.
 * Nothing about the files makes it throw.
 */
export async function readEngineState(
  stateDir: string,
  platform: Pick<EnginePlatform, "os" | "arch"> = currentPlatform(),
): Promise<EngineState> {
  const paths = enginePaths(stateDir)
  const none: EngineState = {
    status: "missing",
    dir: paths.dir,
    library_version: null,
    rules_version: null,
    browser_revision: null,
    browser_version: null,
    node: null,
  }
  let text: string
  try {
    text = await readFile(paths.record, "utf8")
  } catch {
    return none
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = undefined
  }
  if (!isObject(parsed) || !isEngineRecord(parsed)) return { ...none, status: "mismatch", reason: "record" }

  const found: EngineState = {
    ...none,
    library_version: await readLibraryVersion(paths),
    rules_version: await readRulesVersion(paths),
    browser_revision: parsed.browser.revision,
    browser_version: parsed.browser.version,
    node: parsed.node,
  }
  const mismatch = (reason: NonNullable<EngineState["reason"]>): EngineState => ({
    ...found,
    status: "mismatch",
    reason,
  })
  if (!recordMatchesLibrary(parsed) || found.library_version !== LIBRARY_VERSION) return mismatch("library")
  if (
    !recordMatchesRules(parsed) ||
    found.rules_version !== RULES_VERSION ||
    !(await isReadableFile(paths.rulesScript))
  ) {
    return mismatch("rules")
  }
  if (!recordMatchesBrowser(parsed) || !(await isBrowserInstalled(paths))) return mismatch("browser")
  if (parsed.os !== platform.os || parsed.arch !== platform.arch) return mismatch("platform")
  if (!isAbsolute(parsed.node) || !(await isExecutableFile(parsed.node))) return mismatch("node")
  return { ...found, status: "ready" }
}

/**
 * The absolute path of the installed browser's executable, or null when the
 * pinned build holds none. It looks in each directory of the build, in sorted
 * order, for a file this process may execute under the name the library's
 * builds use, and gives the first. It reads files and runs nothing, and
 * nothing about the files makes it throw.
 */
export async function findEngineBrowser(stateDir: string): Promise<string | null> {
  const { browser } = enginePaths(stateDir)
  let entries: Dirent[]
  try {
    entries = await readdir(browser, { withFileTypes: true })
  } catch {
    return null
  }
  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
  for (const directory of directories) {
    const path = join(browser, directory, BROWSER_EXECUTABLE)
    if (await isExecutableFile(path)) return path
  }
  return null
}
