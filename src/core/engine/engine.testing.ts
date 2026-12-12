import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { InstallOptions } from "./install"
import {
  BROWSER_NAME,
  BROWSER_REVISION,
  BROWSER_VERSION,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
} from "./pin"
import {
  MANIFEST_FILE,
  LOCK_FILE,
  RECORD_VERSION,
  RULES_SCRIPT_FILE,
  currentPlatform,
  enginePaths,
  type EnginePlatform,
  type EngineRecord,
} from "./state"

/** What a fake program can be told, as a file of that name beside it: the file's text is the value. */
type FakeSetting =
  | "library-version"
  | "rules-version"
  | "skip-rules-script"
  | "browser-revision"
  | "browser-version"
  | "start-version"
  | "start-output"
  | "fail-ci"
  | "fail-installer"
  | "fail-start"
  | "skip-marker"

/** One call of a fake program, as it saw it. */
export type FakeCall = { args: string[]; cwd: string; env: Record<string, string> }

/** The fake programs of an engine install, and the means to steer them and read what they were called with. */
export type FakeEngine = {
  /** The directory on `env.PATH` that holds the fake `npm`. */
  bin: string
  /** The fake Node executable, an absolute path. */
  node: string
  /** An environment with the fake `npm` on its PATH, proxy variables and a variable no program is named for. */
  env: Record<string, string>
  set(setting: FakeSetting, value?: string): Promise<void>
  npmCalls(): Promise<FakeCall[]>
  nodeCalls(): Promise<FakeCall[]>
}

/** A platform the engine has a build for, whatever machine the tests run on. */
export const TEST_PLATFORM: EnginePlatform = { os: "linux", arch: "x64" }

/** The variables a shell adds to its own environment, which no caller passed. */
const SHELL_ADDED = new Set(["PWD", "OLDPWD", "SHLVL", "_"])

/** The shell commands that append one call of a fake program (its arguments, directory and environment) to the file `log` beside it. */
export const recordCall = (log: string) => `{
  echo "@@call"
  echo "@@cwd=$(pwd)"
  for arg in "$@"; do printf '@@arg=%s\\n' "$arg"; done
  echo "@@env"
  env
  echo "@@end"
} >> "$dir/${log}"`

const FAKE_NPM_SCRIPT = `#!/bin/sh
dir=$(dirname "$0")
${recordCall("npm.calls")}
case "$1" in
  --version)
    echo "10.0.0"
    ;;
  ci)
    if [ -f "$dir/fail-ci" ]; then cat "$dir/fail-ci" >&2; exit 1; fi
    if [ ! -f package.json ] || [ ! -f package-lock.json ]; then echo "npm error no lockfile" >&2; exit 1; fi
    rm -rf node_modules
    library=node_modules/${LIBRARY_NAME}
    mkdir -p "$library"
    version=$(cat "$dir/library-version" 2>/dev/null || echo ${LIBRARY_VERSION})
    revision=$(cat "$dir/browser-revision" 2>/dev/null || echo ${BROWSER_REVISION})
    browser=$(cat "$dir/browser-version" 2>/dev/null || echo ${BROWSER_VERSION})
    printf '{"name":"${LIBRARY_NAME}","version":"%s"}\\n' "$version" > "$library/package.json"
    printf '{"browsers":[{"name":"chromium","revision":"1","browserVersion":"1.0.0.0"},{"name":"${BROWSER_NAME}","revision":"%s","browserVersion":"%s"}]}\\n' "$revision" "$browser" > "$library/browsers.json"
    : > "$library/cli.js"
    rules=node_modules/${RULES_NAME}
    mkdir -p "$rules"
    rules_version=$(cat "$dir/rules-version" 2>/dev/null || echo ${RULES_VERSION})
    printf '{"name":"${RULES_NAME}","version":"%s"}\\n' "$rules_version" > "$rules/package.json"
    if [ ! -f "$dir/skip-rules-script" ]; then printf '/* rules */' > "$rules/${RULES_SCRIPT_FILE}"; fi
    ;;
esac
`

const FAKE_NODE_SCRIPT = `#!/bin/sh
dir=$(dirname "$0")
${recordCall("node.calls")}
case "$1" in
  --input-type=module)
    if [ -f "$dir/fail-start" ]; then cat "$dir/fail-start" >&2; exit 1; fi
    if [ -f "$dir/start-output" ]; then cat "$dir/start-output"; exit 0; fi
    printf '{"version":"%s"}' "$(cat "$dir/start-version" 2>/dev/null || echo ${BROWSER_VERSION})"
    ;;
  *)
    if [ -f "$dir/fail-installer" ]; then cat "$dir/fail-installer" >&2; exit 1; fi
    if [ ! -f "$dir/skip-marker" ]; then
      mkdir -p "$PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-${BROWSER_REVISION}"
      : > "$PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-${BROWSER_REVISION}/INSTALLATION_COMPLETE"
    fi
    ;;
esac
`

const directories: string[] = []

/** Removes every directory `tempDir` made; run it after each test. */
export async function removeTempDirs(): Promise<void> {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
}

/** A new directory, with symlinks resolved, that `removeTempDirs` removes. */
export async function tempDir(): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "engine-")))
  directories.push(dir)
  return dir
}

/** What a promise rejects with, or undefined when it resolves. */
export async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  return undefined
}

/** Writes `content` to `path` as a file anyone may run. */
export async function writeExecutable(path: string, content: string): Promise<void> {
  await writeFile(path, content)
  await chmod(path, 0o755)
}

function parseCalls(text: string): FakeCall[] {
  const calls: FakeCall[] = []
  let call: FakeCall | undefined
  let section: "arg" | "env" | undefined
  for (const line of text.split("\n")) {
    if (line === "@@call") {
      call = { args: [], cwd: "", env: {} }
      calls.push(call)
      section = undefined
    } else if (call === undefined || line === "@@end") {
      section = undefined
    } else if (line.startsWith("@@cwd=")) {
      call.cwd = line.slice("@@cwd=".length)
    } else if (line.startsWith("@@arg=")) {
      call.args.push(line.slice("@@arg=".length))
      section = "arg"
    } else if (line === "@@env") {
      section = "env"
    } else if (section === "arg") {
      call.args[call.args.length - 1] += `\n${line}`
    } else if (section === "env") {
      const name = line.slice(0, line.indexOf("="))
      if (name !== "" && !SHELL_ADDED.has(name)) call.env[name] = line.slice(name.length + 1)
    }
  }
  return calls
}

/** The calls `recordCall` logged to the file at `path`; none when it does not exist. */
export async function readCalls(path: string): Promise<FakeCall[]> {
  try {
    return parseCalls(await readFile(path, "utf8"))
  } catch {
    return []
  }
}

/** A fake `npm` on a private PATH and a fake `node`, controlled by files rather than environment variables. */
export async function fakeEngine(): Promise<FakeEngine> {
  const bin = join(await tempDir(), "bin")
  await mkdir(bin)
  await writeExecutable(join(bin, "npm"), FAKE_NPM_SCRIPT)
  await writeExecutable(join(bin, "node"), FAKE_NODE_SCRIPT)
  return {
    bin,
    node: join(bin, "node"),
    env: {
      PATH: `${bin}:/usr/bin:/bin`,
      HOME: bin,
      SECRET_TOKEN: "leaks",
      HTTPS_PROXY: "https://proxy.example",
      SSL_CERT_FILE: "/cert.pem",
    },
    set: (setting, value = "") => writeFile(join(bin, setting), value),
    npmCalls: () => readCalls(join(bin, "npm.calls")),
    nodeCalls: () => readCalls(join(bin, "node.calls")),
  }
}

/** An environment whose PATH holds no program at all. */
export async function emptyPathEnv(): Promise<Record<string, string>> {
  return { PATH: await tempDir() }
}

/** A state directory that does not exist yet, and a directory holding a manifest and a lockfile to copy. */
export async function engineDirs(): Promise<{ stateDir: string; pinDir: string }> {
  const root = await tempDir()
  const pinDir = join(root, "pin")
  await mkdir(pinDir)
  await writeFile(join(pinDir, MANIFEST_FILE), '{"name":"pinned-manifest"}\n')
  await writeFile(join(pinDir, LOCK_FILE), '{"name":"pinned-lock"}\n')
  return { stateDir: join(root, "state"), pinDir }
}

/** A fake engine and the options for an install into a fresh state directory. */
export type InstallSetup = { fake: FakeEngine; options: InstallOptions }

/** A fake engine and options for an install into a fresh state directory. */
export async function installSetup(): Promise<InstallSetup> {
  const fake = await fakeEngine()
  const { stateDir, pinDir } = await engineDirs()
  return {
    fake,
    options: { stateDir, pinDir, node: fake.node, env: fake.env, sandbox: true, platform: TEST_PLATFORM },
  }
}

/** Lays out an engine as an install leaves it, with a Node that can be run, and returns its record. */
export async function writeReadyEngine(
  stateDir: string,
  platform: EnginePlatform = currentPlatform(),
): Promise<EngineRecord> {
  const paths = enginePaths(stateDir)
  const node = join(await tempDir(), "node")
  await writeExecutable(node, "#!/bin/sh\n")
  const record: EngineRecord = {
    record_version: RECORD_VERSION,
    library: { name: LIBRARY_NAME, version: LIBRARY_VERSION },
    rules: { name: RULES_NAME, version: RULES_VERSION },
    browser: { name: BROWSER_NAME, revision: BROWSER_REVISION, version: BROWSER_VERSION },
    node,
    os: platform.os,
    arch: platform.arch,
  }
  await mkdir(paths.library, { recursive: true })
  await writeFile(join(paths.library, MANIFEST_FILE), JSON.stringify({ name: LIBRARY_NAME, version: LIBRARY_VERSION }))
  await mkdir(paths.rules, { recursive: true })
  await writeFile(join(paths.rules, MANIFEST_FILE), JSON.stringify({ name: RULES_NAME, version: RULES_VERSION }))
  await writeFile(paths.rulesScript, "/* rules */")
  await mkdir(paths.browser, { recursive: true })
  await writeFile(join(paths.browser, "INSTALLATION_COMPLETE"), "")
  await writeFile(paths.record, `${JSON.stringify(record, null, 2)}\n`)
  return record
}

/** Writes a file anyone may run at `directory/name` in the pinned build of an engine's browser, and returns its path. */
export async function writeBrowserExecutable(stateDir: string, directory: string, name: string): Promise<string> {
  const dir = join(enginePaths(stateDir).browser, directory)
  await mkdir(dir, { recursive: true })
  const path = join(dir, name)
  await writeExecutable(path, "#!/bin/sh\n")
  return path
}
