import { chmodSync, existsSync, readdirSync, rmSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { TOOL } from "./measure-skill-cases.mjs"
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
/** The directory of a kept run that the command seals, and that holds the run's home when it does. */
const SEALED_DIR = "sealed"
/** The directory of a kept run that is its home, under the kept directory or under `SEALED_DIR`. */
const HOME_DIR = "home"
/** The directory of a run's home that was its working directory. */
const WORKING_DIR = "cwd"
/** The types of the messages of a trace that are read. */
const TYPE = Object.freeze({ system: "system", assistant: "assistant", user: "user", result: "result" })
/** The subtype of the message that opens a trace. */
const SUBTYPE_INIT = "init"
/** The types of the parts of a message that are read. */
const PART = Object.freeze({ toolUse: "tool_use", toolResult: "tool_result", text: "text" })
/** What joins the text parts of one message. */
const TEXT_JOINER = "\n"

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
 * `{ turn, tool, skill, input }`, where a turn is one message of the model, told by its `message.id`, `skill` is the
 * name a `Skill` call asks for and `input` is the call's input object, empty when it has none), `ended`, the subtype
 * of its last `result` line, and `said`, the final message of the session: the `result` of the last `result` line when
 * that is a string that is not blank, else the text of the last message of the model that holds any text (its text
 * parts joined with a line break), else an empty string. A call whose result is an error has `failed: true`: a skill
 * that was asked for and refused was not loaded. Lines that are blank or no JSON object are skipped.
 */
export function readTrace(text) {
  let model
  let ended
  let finalResult
  let lastText = ""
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
      finalResult = line.result
    } else if (line.type === TYPE.assistant) {
      const id = line.message?.id ?? `anonymous-${anonymous++}`
      if (!turns.has(id)) turns.set(id, turns.size + 1)
      const texts = content.filter((part) => part?.type === PART.text && typeof part.text === "string")
      if (texts.length > 0) lastText = texts.map((part) => part.text).join(TEXT_JOINER)
      for (const part of content) {
        if (part?.type !== PART.toolUse) continue
        const skill = part.name === TOOL.skill && typeof part.input?.skill === "string" ? part.input.skill : undefined
        const input = part.input !== null && typeof part.input === "object" ? part.input : {}
        const call = { turn: turns.get(id), tool: part.name, skill, input }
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
  const result = typeof finalResult === "string" && finalResult.trim() !== "" ? finalResult : undefined
  return { model, calls, ended, said: result ?? lastText }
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

/** Whether the path is an existing directory. */
function isDirectory(path) {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() === true
}

/**
 * The path of what a kept run left in its working directory, from the path of its trace: `sealed/home/cwd` of the
 * kept directory when that is a directory, else `home/cwd`, else nothing. It changes the disk: the directory the run
 * was kept in, and every directory under it, is made readable, writable and searchable by its owner (mode 0700), since
 * the command seals part of it; no file is changed or removed. A path that is not a trace's, or whose directory is not
 * one a run was kept in, gives nothing and changes nothing.
 */
export function openKept(tracePath) {
  const directory = keptDirOf(tracePath)
  if (directory === undefined || !isKept(directory)) return undefined
  openUp(directory)
  return [join(directory, SEALED_DIR, HOME_DIR, WORKING_DIR), join(directory, HOME_DIR, WORKING_DIR)].find(isDirectory)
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
