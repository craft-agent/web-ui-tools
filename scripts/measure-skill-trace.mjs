import { chmodSync, existsSync, readdirSync, rmSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { LINE_BREAK } from "./measure-skill-eval.mjs"

/** The separator between the name of a plugin and the name of its skill. */
const PLUGIN_SEPARATOR = ":"
/** The directory of a kept run that holds the trace. */
const TRACE_DIR = "out"
/** The file of a kept run that is its trace. */
const TRACE_FILE = "trace.jsonl"
/** The path of a trace, relative to the directory a run was kept in. */
const KEPT_TRACE = join(TRACE_DIR, TRACE_FILE)
/** The number of levels from the path of a trace up to the directory a run was kept in. */
const KEPT_LEVELS = 2
/** The number of levels from a run's working directory up to the directory it was kept in. */
const WORKSPACE_LEVELS = 2
/** The entries a directory that a run was kept in may hold. */
const KEPT_ENTRIES = ["config", "out", "sealed", "home", "tmp"]
/** The entry a directory that a run was kept in must hold. */
const KEPT_REQUIRED = "out"
/** The mode that lets the owner read, write and search a directory. */
const OWNER_ALL = 0o700
/** The types of the messages of a trace that are read. */
const TYPE = Object.freeze({ system: "system", assistant: "assistant", user: "user", result: "result" })
/** The subtype of the message that opens a trace. */
const SUBTYPE_INIT = "init"
/** The types of the parts of a message that are read. */
const PART = Object.freeze({ toolUse: "tool_use", toolResult: "tool_result" })
/** The name of the tool that loads a skill. */
const TOOL_SKILL = "Skill"

/** The parsed line of a trace when it is a JSON object, or nothing. */
function parseLine(line) {
  try {
    const value = JSON.parse(line)
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}

/**
 * What the trace of a run holds: the `model` of its first `init` line, its `calls` (every tool use of the model, as
 * `{ turn, tool, skill }`, where a turn is one message of the model, told by its `message.id`, and `skill` is the
 * name a `Skill` call asks for), and `ended`, the subtype of its last `result` line. A call whose result is an error
 * has `failed: true`: a skill that was asked for and refused was not loaded. Lines that are blank or no JSON object are
 * skipped.
 */
export function readTrace(text) {
  let model
  let ended
  const calls = []
  const turns = new Map()
  /** The calls by the id their results name. */
  const byId = new Map()
  let anonymous = 0
  for (const raw of text.split(LINE_BREAK)) {
    const line = raw.trim() === "" ? undefined : parseLine(raw)
    if (line === undefined) continue
    const content = Array.isArray(line.message?.content) ? line.message.content : []
    if (line.type === TYPE.system && line.subtype === SUBTYPE_INIT) {
      if (model === undefined) model = line.model
    } else if (line.type === TYPE.result) {
      ended = line.subtype
    } else if (line.type === TYPE.assistant) {
      const id = line.message?.id ?? `anonymous-${anonymous++}`
      if (!turns.has(id)) turns.set(id, turns.size + 1)
      for (const part of content) {
        if (part?.type !== PART.toolUse) continue
        const skill = part.name === TOOL_SKILL && typeof part.input?.skill === "string" ? part.input.skill : undefined
        const call = { turn: turns.get(id), tool: part.name, skill }
        calls.push(call)
        if (typeof part.id === "string") byId.set(part.id, call)
      }
    } else if (line.type === TYPE.user) {
      for (const part of content) {
        if (part?.type !== PART.toolResult || part.is_error !== true) continue
        const call = byId.get(part.tool_use_id)
        if (call !== undefined) call.failed = true
      }
    }
  }
  return { model, calls, ended }
}

/** The name of a skill without the name of the plugin it comes from; a name under another plugin stays whole. */
export function skillName(called, plugin) {
  const prefix = plugin + PLUGIN_SEPARATOR
  return called.startsWith(prefix) ? called.slice(prefix.length) : called
}

/** The directory a run was kept in, from the path of its trace, or nothing for a path that is not a trace's. */
export function keptDirOf(tracePath) {
  if (typeof tracePath !== "string") return undefined
  const out = dirname(tracePath)
  if (basename(tracePath) !== TRACE_FILE || basename(out) !== TRACE_DIR) return undefined
  let directory = tracePath
  for (let level = 0; level < KEPT_LEVELS; level += 1) directory = dirname(directory)
  return directory
}

/** The path where the command keeps the trace of the run that had `workspace` as its working directory. */
export function keptTraceOf(workspace) {
  let directory = workspace
  for (let level = 0; level < WORKSPACE_LEVELS; level += 1) directory = dirname(directory)
  return join(directory, KEPT_TRACE)
}

/** Whether the directory is one a run was kept in: it holds `out` and no entry but the ones a kept run holds. */
function isKept(directory) {
  if (!existsSync(directory)) return false
  try {
    const entries = readdirSync(directory)
    return entries.includes(KEPT_REQUIRED) && entries.every((entry) => KEPT_ENTRIES.includes(entry))
  } catch {
    return false
  }
}

/** Makes the directory and every directory under it readable, writable and searchable by its owner. */
function openUp(directory) {
  chmodSync(directory, OWNER_ALL)
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) openUp(join(directory, entry.name))
  }
}

/**
 * Removes the directories that runs were kept in, by the paths of their traces, and gives `{ removed, left }`, two
 * lists of directories. A directory that is not one a run was kept in is left alone. The command seals part of a kept
 * run, so each directory is opened up before it is removed. A path listed twice is handled once.
 */
export function removeKept(tracePaths) {
  const removed = []
  const left = []
  const directories = new Set(tracePaths.map(keptDirOf).filter((directory) => directory !== undefined))
  for (const directory of directories) {
    if (!isKept(directory)) {
      left.push(directory)
      continue
    }
    openUp(directory)
    rmSync(directory, { recursive: true, force: true })
    removed.push(directory)
  }
  return { removed, left }
}
