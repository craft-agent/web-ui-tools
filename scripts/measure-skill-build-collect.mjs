import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { sessionOf } from "./measure-skill-load-session.mjs"

/** The file of a batch's directory that holds its sessions. */
export const SESSIONS_FILE = "sessions.json"
/** The file that holds what the page check and the motion probe found on the starts and on the builds. */
export const FACTS_FILE = "facts.json"
/** The file that holds the pairs a person is shown, without the arms. */
export const BLIND_FILE = "blind.json"
/** The file that holds which build each id of the pairs is, and the pairs that were left out. */
export const KEY_FILE = "key.json"
/** The directory of a batch's directory that holds what sessions left. */
export const BUILDS_DIR = "builds"
/** The directory of a batch's directory that holds the traces of its sessions. */
export const TRACES_DIR = "traces"
/** Why a session that ran has no build: the directory it worked in was not found. */
export const NO_WORKSPACE = "no_workspace"
/** The file of a project a session's copy always differs in: the address of its preview is written into it. */
export const README = "README.md"

/** The spaces of one level of indentation in the sessions file. */
const JSON_INDENT = 2
/** The end of the name of the file the sessions file is written to before it is renamed. */
const TEMPORARY_SUFFIX = ".tmp"
/** The separator of the paths `changedOf` gives. */
const PATH_SEPARATOR = "/"

/** The name a build is kept under, below `BUILDS_DIR`: `<task>/<arm>-<n>`, n being the index plus one. */
export const buildName = (task, arm, index) => `${task}/${arm}-${index + 1}`

/**
 * What one run gave, as a session of an arm: `sessionOf`'s session with `task` (the task's id) in place of `request`,
 * and `arm`. `run`, `trace`, `plugin` and `skills` are what `sessionOf` takes, which decides whether the session ran.
 * A session that ran also has `skill` (whether the task's skill was loaded) and `said` (its final message); one that
 * did not keeps `ran: false` and its `reason`, and nothing more.
 */
export function buildSessionOf(run, trace, task, { plugin, skills, arm }) {
  const { request, ...session } = sessionOf(run, trace, { plugin, skills })
  const own = { task: task.id, ...session, arm }
  if (!own.ran) return own
  return { ...own, skill: own.loaded.includes(task.skill), said: trace.said }
}

/**
 * The files and links under `root` by their path relative to it, written with `/`, as a map to the path on disk. A
 * link is a leaf: it is not followed.
 */
function leavesOf(root) {
  const leaves = new Map()
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) walk(path)
      else leaves.set(relative(root, path).split(sep).join(PATH_SEPARATOR), path)
    }
  }
  walk(root)
  return leaves
}

/** Where the link at `path` points, or nothing when it is no link. */
const targetOf = (path) => (lstatSync(path).isSymbolicLink() ? readlinkSync(path) : undefined)

/** Whether two leaves are the same: links that point to the same place, or files of the same bytes. */
function sameLeaf(one, other) {
  const target = targetOf(one)
  if (target !== targetOf(other)) return false
  return target !== undefined || readFileSync(one).equals(readFileSync(other))
}

/**
 * The files in which the directory `build` differs from the project `start`: each path that is in one and not the
 * other, or in both with other bytes, relative to the directories, written with `/` and sorted. Both directories are
 * walked whole and no symbolic link is followed: a link is compared by where it points. `README` at the top is left
 * out, since a session's copy of it always has the address of its preview written into it.
 */
export function changedOf(start, build) {
  const was = leavesOf(start)
  const now = leavesOf(build)
  const paths = new Set([...was.keys(), ...now.keys()])
  paths.delete(README)
  return [...paths].filter((path) => !was.has(path) || !now.has(path) || !sameLeaf(was.get(path), now.get(path))).sort()
}

/**
 * Keeps what a session left: copies the directory `workspace` to `<dir>/builds/<buildName>` (links as they are). A
 * directory already there is removed first: the batch refuses, before it runs, every session the sessions file holds,
 * so a directory found here belongs to no session, and is what a call that broke after copying its builds and before
 * writing the file left. It gives `{ build, changed }`: the name the build is kept under, and the files in which it
 * differs from the project `start` (see `changedOf`).
 */
export function keepBuild(dir, session, workspace, start) {
  const build = buildName(session.task, session.arm, session.index)
  const target = join(dir, BUILDS_DIR, build)
  if (existsSync(target)) rmSync(target, { recursive: true, force: true })
  mkdirSync(dirname(target), { recursive: true })
  cpSync(workspace, target, { recursive: true, verbatimSymlinks: true })
  return { build, changed: changedOf(start, target) }
}

/** The JSON file `name` of `dir` as it is, or nothing when there is none. A file that is no JSON throws. */
export function readKept(dir, name) {
  const file = join(dir, name)
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined
}

/** Writes `data` as the JSON file `name` of `dir` whole: to a file beside it first, which is then renamed over it. */
export function writeKept(dir, name, data) {
  const file = join(dir, name)
  const temporary = `${file}${TEMPORARY_SUFFIX}`
  mkdirSync(dir, { recursive: true })
  writeFileSync(temporary, `${JSON.stringify(data, null, JSON_INDENT)}\n`)
  renameSync(temporary, file)
}

/** The sessions file of `dir` as it is, or nothing when there is none. A file that is there and is no JSON throws. */
export const readSessions = (dir) => readKept(dir, SESSIONS_FILE)

/** Writes `data` as the sessions file of `dir` whole: to a file beside it first, which is then renamed over it. */
export const writeSessions = (dir, data) => writeKept(dir, SESSIONS_FILE, data)

/**
 * The sessions of `mine` that `held` already has, each as `<arm> <task> run <n>`: a batch must not run them again.
 * `held` is the sessions already kept, and `mine` is `[{ task, arm, index }]`.
 */
export function alreadyHeld(held, mine) {
  const has = new Set(held.map((one) => buildName(one.task, one.arm, one.index)))
  return mine
    .filter((one) => has.has(buildName(one.task, one.arm, one.index)))
    .map((one) => `${one.arm} ${one.task} run ${one.index + 1}`)
}
