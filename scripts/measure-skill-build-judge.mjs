import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import { firstLine } from "./measure-shared.mjs"
import { BUILDS_DIR, buildName } from "./measure-skill-build-collect.mjs"

/** The directory of `dir` that holds the directories a judge's sessions start in. */
export const JUDGE_DIR = "judge"
/** The file of `dir` that holds what the judges said. */
export const JUDGE_FILE = "judge.json"
/** The two orders a pair is judged in: which of `a` and `b` the judge sees as `one`. */
export const ORDERS = ["ab", "ba"]

/** The order in which the judge sees `a` as `one`. */
const A_FIRST = ORDERS[0]

/** The file of a case that holds the request. */
const REQUEST_FILE = "REQUEST.md"
/** The names of the three directories of a case: the page as it was and the two versions. */
const SIDES = Object.freeze({ start: "start", one: "one", two: "two" })
/** The kind of task whose request asks for motion. */
const MOTION_KIND = "motion"
/** The bases a judge is shown. */
const BASIS = Object.freeze({ pictures: "pictures", source: "source" })
/** The extensions of the files a judge reads where it is shown the source. */
const SOURCE_EXTENSIONS = new Set([".html", ".css", ".js", ".mjs", ".svg"])
/** The prefix of the temporary directory the pictures are made in. */
const TEMP_PREFIX = "judge-shots-"
/** The form of the line that carries a choice. */
const CHOICE_LINE = /^choice:\s*(one|two|none)\s*$/i

/** The opening of a message, the same for every basis. */
const OPENING =
  "Two people were each given the same web page and the same request, and each handed back a version of the page. `REQUEST.md` holds the request."

/** The closing of a message: the line the judge begins its reply with. */
const CLOSING =
  "Begin your reply with a line that is exactly `CHOICE: one`, `CHOICE: two` or `CHOICE: none` (none: neither is better, or you cannot tell). Then give your reasons in at most five short lines."

/** The one message of a judge's session, by basis. */
const PROMPTS = Object.freeze({
  [BASIS.pictures]: [
    `${OPENING} The directories \`start\`, \`one\` and \`two\` hold pictures of the page as it was and of the two versions: \`window-1.png\`, \`window-2.png\` and so on are the page in a desktop window 1440 pixels wide, from the top down, and \`phone-1.png\` and so on are the same page on a phone 375 pixels wide.`,
    "Read the request and look at every picture. Then say which version better does what the request asks, as the person who wrote it would judge on seeing the two side by side. Judge what the pictures show and nothing else.",
    CLOSING,
  ].join("\n\n"),
  [BASIS.source]: [
    `${OPENING} The directories \`start\`, \`one\` and \`two\` hold the files of the page as it was and of the two versions.`,
    "The request asks for motion, which you cannot watch here. Read the request and the files, and work out what a visitor would see in each version. Then say which version better does what the request asks, as the person who wrote it would judge on seeing the two side by side.",
    CLOSING,
  ].join("\n\n"),
})

/** What a judge is shown of a kind of task: pictures of the pages, or their files where the request asks for motion. */
export function basisOf(kind) {
  return kind === MOTION_KIND ? BASIS.source : BASIS.pictures
}

/** The one message of a judge's session, for a basis. */
export function promptOf(basis) {
  const prompt = PROMPTS[basis]
  if (prompt === undefined) throw new Error(`not a basis: ${basis}`)
  return prompt
}

/** The id of a case: `<pair>-<order>`. */
export function caseId(pair, order) {
  return `${pair}-${order}`
}

/** Copies the files of `from` that a judge reads into `to`, in their sub-directories; no link is followed or copied. */
function copySource(from, to) {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      const inside = join(to, entry.name)
      copySource(join(from, entry.name), inside)
      if (readdirSync(inside).length === 0) rmSync(inside, { recursive: true })
    } else if (entry.isFile() && SOURCE_EXTENSIONS.has(extname(entry.name).toLowerCase()))
      copyFileSync(join(from, entry.name), join(to, entry.name))
  }
}

/** The pictures of a directory, made once into `cache` and kept for every case that asks for them. */
async function picturesOf(cache, shots, directory, page) {
  if (!cache.made.has(directory)) {
    const out = mkdtempSync(join(cache.root, "shots-"))
    cache.made.set(directory, { out, result: await shots(directory, page, out) })
  }
  return cache.made.get(directory)
}

/** Fills `target` with what a basis shows of `directory`: `{ notRun }` where it cannot. */
async function fill(basis, target, directory, page, cache, shots) {
  if (basis === BASIS.source) {
    try {
      copySource(directory, target)
    } catch (error) {
      return { notRun: firstLine(error.message ?? String(error)) }
    }
    return {}
  }
  const { out, result } = await picturesOf(cache, shots, directory, page)
  if (result.notRun !== undefined) return { notRun: result.notRun }
  mkdirSync(target, { recursive: true })
  for (const file of result.files) copyFileSync(join(out, file), join(target, file))
  return {}
}

/**
 * Makes the directory each judge's session starts in, `<dir>/judge/<case>/`, for each pair of `blind` in each of the
 * two `ORDERS`, and gives `{ cases, left }`: `cases` is `[{ id, pair, order, basis, request, directory }]`, `request`
 * being the session's message and `directory` the absolute path of the case; `left` is `[{ id, why }]`, the cases that
 * could not be made.
 *
 * A case holds `REQUEST.md`, the request of the task as it is, and three directories: `start`, the starting project of
 * the task (`<projects>/<task.project>`), and `one` and `two`, the two builds of the pair (`<dir>/builds/<buildName>`),
 * `one` being `a` in the order `ab` and `b` in the order `ba`. A directory that is already there is removed first.
 *
 * With the basis `pictures` each of the three holds the pictures `shots(directory, page, out)` gives, `{ files }` or
 * `{ notRun }`, the latter leaving the case out. With the basis `source` each holds a copy of the files of its
 * directory that end in `.html`, `.css`, `.js`, `.mjs` or `.svg`, and no other file.
 */
export async function prepareCases({ dir, projects, tasks, blind, key, shots }) {
  const cases = []
  const left = []
  const cache = { root: mkdtempSync(join(tmpdir(), TEMP_PREFIX)), made: new Map() }
  try {
    for (const pair of blind.pairs) {
      const task = tasks.find((one) => one.id === pair.task)
      const basis = basisOf(pair.kind)
      const request = promptOf(basis)
      const builds = [pair.a, pair.b].map((id) => {
        const { arm, index } = key.ids[id]
        return join(dir, BUILDS_DIR, buildName(task.id, arm, index))
      })
      for (const order of ORDERS) {
        const id = caseId(pair.id, order)
        const directory = join(dir, JUDGE_DIR, id)
        rmSync(directory, { recursive: true, force: true })
        const sources = {
          [SIDES.start]: join(projects, task.project),
          [SIDES.one]: order === A_FIRST ? builds[0] : builds[1],
          [SIDES.two]: order === A_FIRST ? builds[1] : builds[0],
        }
        let why
        mkdirSync(directory, { recursive: true })
        for (const [side, source] of Object.entries(sources)) {
          const filled = await fill(basis, join(directory, side), source, pair.page, cache, shots)
          if (filled.notRun !== undefined) {
            why = `${side}: ${filled.notRun}`
            break
          }
        }
        if (why !== undefined) {
          rmSync(directory, { recursive: true, force: true })
          left.push({ id, why })
          continue
        }
        writeFileSync(join(directory, REQUEST_FILE), task.request)
        cases.push({ id, pair: pair.id, order, basis, request, directory })
      }
    }
  } finally {
    rmSync(cache.root, { recursive: true, force: true })
  }
  return { cases, left }
}

/** What a judge's final message chose: "one", "two", "none", or nothing when it has no line of the form asked for. */
export function choiceOf(said) {
  const first = String(said ?? "")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "")
  return CHOICE_LINE.exec(first ?? "")?.[1].toLowerCase()
}

/** A judge's choice as a side of the pair: "a", "b" or "none" for a choice and an order, or nothing. */
export function sideOf(choice, order) {
  if (choice === "none") return "none"
  if (choice !== "one" && choice !== "two") return undefined
  if (!ORDERS.includes(order)) return undefined
  return (choice === "one") === (order === A_FIRST) ? "a" : "b"
}
