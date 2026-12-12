import { join } from "node:path"
import {
  BROWSER_REVISION,
  BROWSER_VERSION,
  LIBRARY_NAME,
  LIBRARY_VERSION,
  RULES_NAME,
  RULES_VERSION,
  ToolError,
  findEngineBrowser,
  installEngine,
  readEngineState,
  type EngineState,
} from "../core"
import { PROJECT } from "../project"
import {
  STATE_DIR_FLAG,
  handleCommandError,
  parseCommandInstall,
  parseCommandStateDir,
  printCommandError,
  type CommandInstall,
  type CommandStateDir,
} from "./command-args"
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE, type CommandIo } from "./command-io"

const NO_BROWSER_SANDBOX_FLAG = "--no-browser-sandbox"
const USAGE = `Use engine install [${STATE_DIR_FLAG} <path>] [${NO_BROWSER_SANDBOX_FLAG}] or engine status [${STATE_DIR_FLAG} <path>].`
const PIN_DIR_PART = "engine"
const UNKNOWN = "unknown"
/** What the `browser:` line says when the build holds no executable. */
const NOT_FOUND = "not found"
const NEEDS_NODE =
  "engine install must run under Node.js, which the engine's driver also runs under. Run this command line with node."
const SHELL_SAFE = /^[A-Za-z0-9_\/.,:=@%+-]+$/

function shellWord(value: string): string {
  return SHELL_SAFE.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`
}

function installCommand({ stateDir, fromFlag }: CommandStateDir): string {
  const command = `${PROJECT.cli} engine install`
  return fromFlag ? `${command} ${STATE_DIR_FLAG} ${shellWord(stateDir)}` : command
}

async function install(target: CommandInstall, io: CommandIo): Promise<number> {
  try {
    if (io.node === undefined) throw new ToolError("invalid_argument", NEEDS_NODE)
    if (io.ownDir === undefined) {
      throw new ToolError("internal_error", "The directory the tools are installed in is not known.")
    }
    const state = await installEngine({
      stateDir: target.stateDir,
      pinDir: join(io.ownDir, PIN_DIR_PART),
      node: io.node,
      env: io.env,
      sandbox: target.sandbox,
      platform: io.platform?.(),
      signal: io.signal,
      progress: (line) => io.stderr(`${line}\n`),
    })
    io.stdout(
      `The engine is ready: ${LIBRARY_NAME} ${LIBRARY_VERSION} with Chromium headless shell ${BROWSER_VERSION} and ${RULES_NAME} ${RULES_VERSION} in ${state.dir}.\n`,
    )
    return EXIT_OK
  } catch (error) {
    return handleCommandError(error, io, { abortMessage: "Cancelled." })
  }
}

/** What differs from the pin, as the sentence in parentheses of the `needs reinstall` line. */
function mismatchReason(state: EngineState): string {
  switch (state.reason) {
    case "library":
      return `found ${LIBRARY_NAME} ${state.library_version ?? UNKNOWN}; this release pins ${LIBRARY_VERSION}`
    case "rules":
      return `found ${RULES_NAME} ${state.rules_version ?? UNKNOWN}; this release pins ${RULES_VERSION}`
    case "browser":
      return `found Chromium headless shell ${state.browser_version ?? UNKNOWN}, revision ${state.browser_revision ?? UNKNOWN}; this release pins ${BROWSER_VERSION}, revision ${BROWSER_REVISION}`
    case "platform":
      return "it was installed on another platform"
    case "node":
      return `the Node it was installed with is gone: ${state.node ?? UNKNOWN}`
    default:
      return "its record is not one this release reads"
  }
}

/** The lines `status` prints; `browser` is the path of the browser's executable, which only a ready engine names. */
function statusLines(state: EngineState, target: CommandStateDir, browser: string | null): string[] {
  switch (state.status) {
    case "ready":
      return [
        `engine: ready (${LIBRARY_NAME} ${state.library_version ?? UNKNOWN}, Chromium headless shell ${state.browser_version ?? UNKNOWN}, ${RULES_NAME} ${state.rules_version ?? UNKNOWN})`,
        `directory: ${state.dir}`,
        `browser: ${browser ?? NOT_FOUND}`,
        `node: ${state.node ?? UNKNOWN}`,
      ]
    case "missing":
      return ["engine: not installed", `run: ${installCommand(target)}`]
    case "mismatch":
      return [`engine: needs reinstall (${mismatchReason(state)})`, `run: ${installCommand(target)}`]
  }
}

async function status(target: CommandStateDir, io: CommandIo): Promise<number> {
  try {
    const state = await readEngineState(target.stateDir)
    const browser = state.status === "ready" ? await findEngineBrowser(target.stateDir) : null
    io.stdout(`${statusLines(state, target, browser).join("\n")}\n`)
    return state.status === "ready" ? EXIT_OK : EXIT_FAILED
  } catch (error) {
    return handleCommandError(error, io)
  }
}

/** Reads a command's arguments with `parse`, which refuses what the command does not take, then runs `action` on them. */
async function runAction<T>(
  argv: string[],
  io: CommandIo,
  parse: (argv: string[], io: CommandIo) => T,
  action: (target: T, io: CommandIo) => Promise<number>,
): Promise<number> {
  let target: T
  try {
    target = parse(argv, io)
  } catch (error) {
    return handleCommandError(error, io, { mode: "usage" })
  }
  return action(target, io)
}

const ACTIONS: Partial<Record<string, (argv: string[], io: CommandIo) => Promise<number>>> = {
  install: (argv, io) => runAction(argv, io, parseCommandInstall, install),
  status: (argv, io) => runAction(argv, io, parseCommandStateDir, status),
}

/** Runs a person's engine command, with progress and errors on stderr and results on stdout. */
export async function runEngineCommand(argv: string[], io: CommandIo): Promise<number> {
  const [name, ...rest] = argv
  const action = name !== undefined && Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined
  if (!action) {
    printCommandError(io, USAGE)
    return EXIT_USAGE
  }
  return action(rest, io)
}
