import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

/** The directory of a copy that holds its eval cases. */
export const EVAL_DIR = "evals"
/** The built-in tools a session is given, in order. */
const BUILT_IN_TOOLS = ["Read", "Glob", "Grep", "Skill", "Bash", "Write", "Edit"]
/** The built-in tools the command withholds until they are granted. */
const WITHHELD_TOOLS = ["Bash", "Write", "Edit"]
/** The file of a case that holds its prompt, relative to the case's directory. */
const PROMPT_FILE = "prompt.md"
/** The file of a case that describes it, relative to the case's directory. */
const CASE_FILE = "case.yaml"
/** The script of a case that makes its working directory, relative to the case's directory. */
const SCAFFOLD_FILE = "scaffold.sh"
/** The directory of a case that holds its graders, relative to the case's directory. */
const GRADERS_DIR = "graders"
/** The mode of the scaffold script. */
const EXECUTABLE_MODE = 0o755
/** The version of the schema the command reads a case's description by. */
const CASE_SCHEMA_VERSION = "1.1"
/** What a case name must look like: it starts with a letter or a digit. */
export const CASE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
/** What a skill name must look like. */
const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/
/** What a tool name must look like. */
const TOOL_NAME = /^[A-Za-z0-9_-]+$/
/** What the address of the workspace server must look like: the loopback address, a port and the secret. */
const WORKSPACE_URL = /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]+$/
/** The line that opens and closes front matter, and that a request must not start with, as it would close it early. */
const FRONT_MATTER_MARK = "---"

/** The name of the grader that says whether a skill was loaded. */
export const loadGrader = (skill) => `loads-${skill}`

/** The prefix of the name a session gives a tool of a plugin's server. */
const serverPrefix = (plugin, server) => `mcp__plugin_${plugin.name}_${server}__`

/**
 * The tools a session is given, as two lists that mean different things: `allowed` is every tool the session may call
 * (the built-in tools, then each tool of each server of the plugin, by the name the session gives it), and `grant` is
 * what the command is told to grant up front (each server's tools as one pattern, then the built-in tools it
 * withholds). `toolIds` are the ids of the tools a server registers.
 */
export function toolsOf(plugin, toolIds) {
  const allowed = [...BUILT_IN_TOOLS]
  const grant = []
  for (const server of plugin.servers) {
    const prefix = serverPrefix(plugin, server)
    for (const id of toolIds) allowed.push(`${prefix}${id}`)
    grant.push(`${prefix}*`)
  }
  grant.push(...WITHHELD_TOOLS)
  return { allowed, grant }
}

/** Throws an error naming the value when it does not match the pattern. */
function expectMatch(label, value, pattern) {
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new Error(`${label} is not valid: ${JSON.stringify(value)}`)
  }
}

/** Throws an error naming the value when it is no whole number of 1 or more. */
function expectCount(label, value) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${label} must be a whole number of 1 or more: ${JSON.stringify(value)}`)
  }
}

/**
 * The files of the case of one request, as a map of paths relative to the case's directory to their text: the prompt,
 * the description, the scaffold script and a grader for each skill. What goes into the files is checked first, since
 * the scaffold script is run by a shell and the rest is read by the command: the request's id, the skill and tool
 * names and the workspace address must match their patterns, `turns` and `seconds` must be whole numbers of 1 or more,
 * and the request must not be blank or start with front matter. Anything else throws, naming the value.
 */
export function caseFiles(one, { skills, tools, turns, seconds, workspaceUrl }) {
  expectMatch("the case id", one.id, CASE_NAME)
  for (const skill of skills) expectMatch("the skill name", skill, SKILL_NAME)
  for (const tool of tools) expectMatch("the tool name", tool, TOOL_NAME)
  expectMatch("the workspace url", workspaceUrl, WORKSPACE_URL)
  expectCount("turns", turns)
  expectCount("seconds", seconds)
  if (
    typeof one.request !== "string" ||
    one.request.trim() === "" ||
    one.request.trim().startsWith(FRONT_MATTER_MARK)
  ) {
    throw new Error(`the request of ${one.id} is blank or starts with ${FRONT_MATTER_MARK}`)
  }
  const files = new Map()
  files.set(
    PROMPT_FILE,
    [
      FRONT_MATTER_MARK,
      `max_turns: ${turns}`,
      `timeout_seconds: ${seconds}`,
      "allowed_tools:",
      ...tools.map((tool) => `  - ${tool}`),
      FRONT_MATTER_MARK,
      "",
      one.request.trim(),
      "",
    ].join("\n"),
  )
  files.set(
    CASE_FILE,
    [
      `schema_version: "${CASE_SCHEMA_VERSION}"`,
      `name: ${one.id}`,
      "context:",
      `  scaffold_script: ${SCAFFOLD_FILE}`,
      "",
    ].join("\n"),
  )
  files.set(
    SCAFFOLD_FILE,
    [
      "#!/bin/bash",
      "set -euo pipefail",
      `curl -sf --get --data-urlencode "dir=$PWD" '${workspaceUrl}/${one.id}' >/dev/null`,
      "",
    ].join("\n"),
  )
  for (const skill of skills) {
    files.set(
      `${GRADERS_DIR}/${loadGrader(skill)}.md`,
      [
        FRONT_MATTER_MARK,
        "type: tool_used",
        "tool: Skill",
        `input_match: '"skill"\\s*:\\s*"(?:[\\w-]+:)?${skill}"'`,
        FRONT_MATTER_MARK,
        "",
      ].join("\n"),
    )
  }
  return files
}

/**
 * Writes the cases of the requests into the `EVAL_DIR` of a copy, one directory for each request, and gives the
 * directories in the requests' order. Two requests with one id throw before anything is written. `options` are those of
 * `caseFiles`.
 */
export function writeCases(copy, requests, options) {
  const ids = new Set()
  for (const one of requests) {
    if (ids.has(one.id)) throw new Error(`two requests share the id ${JSON.stringify(one.id)}`)
    ids.add(one.id)
  }
  const written = []
  for (const one of requests) {
    const directory = resolve(copy, EVAL_DIR, one.id)
    for (const [name, text] of caseFiles(one, options)) {
      const path = join(directory, name)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, text)
    }
    chmodSync(join(directory, SCAFFOLD_FILE), EXECUTABLE_MODE)
    written.push(directory)
  }
  return written
}
