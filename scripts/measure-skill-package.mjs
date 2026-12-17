import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { LINE_BREAK, NOT_FOUND_CODE, readJson } from "./measure-skill-eval.mjs"

/** The manifest of a plugin, relative to a copy. */
const PLUGIN_MANIFEST = join(".claude-plugin", "plugin.json")
/** The manifests of a copy that declare servers, relative to the copy, in the order they are changed. */
const SERVER_MANIFESTS = [PLUGIN_MANIFEST, ".mcp.json"]
/** The flag that gives a server the state directory. */
const STATE_DIR_FLAG = "--state-dir"
/** The file of a copy that gives its version, relative to the copy. */
const PACKAGE_FILE = "package.json"
/** The directory of a copy that holds its skills. */
const SKILLS_DIR = "skills"
/** The file that makes a directory of the skills directory a skill. */
const SKILL_FILE = "SKILL.md"
/** The command line of a copy, relative to the copy. */
const CLI_FILE = join("dist", "cli.js")
/** The argument that makes the command line of a copy list its tools. */
const LIST_ARGUMENT = "list"
/** The extension of the packed file, added to the name of the directory it is unpacked into. */
const PACKED_EXTENSION = ".tgz"
/** The spaces of one level of indentation in a manifest that is written. */
const JSON_INDENT = 2
/** What `pnpm pack` is told so that it runs none of the package's lifecycle scripts. */
const NO_SCRIPTS = "--config.ignore-scripts=true"
/** How a program's output is wired: nothing in, nothing out and its errors kept. */
const QUIET_STDIO = ["ignore", "ignore", "pipe"]
/** How the output of the listing is wired: nothing in, both out kept. */
const LISTING_STDIO = ["ignore", "pipe", "pipe"]

/** The first line of a text, ended by a line break of either kind; unlike the shared one it keeps no `\r`. */
const firstLine = (text) => String(text).split(LINE_BREAK, 1)[0]

/** Runs a program, and gives a failure a message that names the program and says why. */
function runProgram(run, program, args, options) {
  try {
    run(program, args, options)
  } catch (error) {
    if (error?.code === NOT_FOUND_CODE) {
      throw Object.assign(new Error(`${program} is not on PATH`), { notRun: true })
    }
    const stderr = error?.stderr ? firstLine(error.stderr).trim() : ""
    throw new Error(`${program} failed: ${stderr || firstLine(error?.message ?? error)}`)
  }
}

/**
 * Packs the package at `root` as it is published and unpacks it into `directory`, which is made if it is missing. The
 * pack runs none of the package's lifecycle scripts, so that packing builds nothing and runs no code of the package; the
 * build must be there already. The packed file is removed at the end, also when a step fails. A program that is not on
 * the path throws an error with `notRun`; any other failure throws an error that names the program and the first line
 * of why. `run` stands in for `execFileSync`.
 */
export function unpackPackage(root, directory, run = execFileSync) {
  const packed = `${directory}${PACKED_EXTENSION}`
  mkdirSync(directory, { recursive: true })
  try {
    runProgram(run, "pnpm", ["pack", NO_SCRIPTS, "--out", packed], { cwd: root, stdio: QUIET_STDIO })
    runProgram(run, "tar", ["-xzf", packed, "-C", directory, "--strip-components=1"], { stdio: QUIET_STDIO })
  } finally {
    rmSync(packed, { force: true })
  }
}

/** Whether a value is an object that is no array. */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value)

/** The arguments with the flag and its value taken out. */
function withoutFlag(args) {
  const at = args.indexOf(STATE_DIR_FLAG)
  return at === -1 ? args : [...args.slice(0, at), ...args.slice(at + 2)]
}

/**
 * Gives each server of a copy the state directory, by writing `--state-dir <stateDir>` at the end of its arguments in
 * the manifests of `SERVER_MANIFESTS`, and gives the names of the manifests it wrote. A flag that is there already is
 * replaced, so a second call with the same directory changes nothing more. A manifest that is missing, is no JSON
 * object or declares no server is left as it is.
 */
export function giveStateDir(copy, stateDir) {
  const changed = []
  for (const name of SERVER_MANIFESTS) {
    const path = join(copy, name)
    if (!existsSync(path)) continue
    const data = readJson(path)
    if (!isObject(data) || !isObject(data.mcpServers)) continue
    const servers = Object.values(data.mcpServers).filter(isObject)
    if (servers.length === 0) continue
    for (const server of servers) {
      const args = Array.isArray(server.args) ? server.args : []
      server.args = [...withoutFlag(args), STATE_DIR_FLAG, stateDir]
    }
    writeFileSync(path, JSON.stringify(data, null, JSON_INDENT) + "\n")
    changed.push(name)
  }
  return changed
}

/** The plugin's name and the names of its servers, from the manifest of a copy; a copy with no manifest throws. */
export function pluginOf(copy) {
  const path = resolve(copy, PLUGIN_MANIFEST)
  const data = readJson(path)
  if (!isObject(data) || typeof data.name !== "string") {
    throw new Error(`the copy has no plugin manifest: ${path}`)
  }
  return { name: data.name, servers: Object.keys(data.mcpServers ?? {}) }
}

/** The version a copy's `package.json` gives. A copy with no readable `package.json` throws. */
export function versionOf(copy) {
  return JSON.parse(readFileSync(join(copy, PACKAGE_FILE), "utf8")).version
}

/** The names of a copy's skills, sorted: the directories of its skills directory that hold a skill file. */
export function skillsOf(copy) {
  const root = join(copy, SKILLS_DIR)
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, SKILL_FILE)))
    .map((entry) => entry.name)
    .sort()
}

/**
 * Removes the directory of a copy that holds its skills, every skill in it, and gives whether the copy had one. Nothing
 * else of the copy changes: its tools, its manifests and its state directory stay as they are.
 */
export function dropSkills(copy) {
  const root = join(copy, SKILLS_DIR)
  if (!existsSync(root)) return false
  rmSync(root, { recursive: true, force: true })
  return true
}

/** The ids of the tools a copy's server registers. */
export function toolIdsOf(copy, run = execFileSync) {
  const output = run(process.execPath, [join(copy, CLI_FILE), LIST_ARGUMENT], {
    encoding: "utf8",
    stdio: LISTING_STDIO,
  })
  let tools
  try {
    tools = JSON.parse(output)
  } catch {
    tools = undefined
  }
  if (!Array.isArray(tools) || !tools.every((tool) => isObject(tool) && typeof tool.id === "string")) {
    throw new Error("the copy's command line did not list its tools")
  }
  return tools.map((tool) => tool.id)
}
