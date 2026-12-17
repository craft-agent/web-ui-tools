import { randomBytes, randomInt } from "node:crypto"
import { ARMS } from "./measure-skill-follow-session.mjs"

/** How many bytes an id of a pair's build is drawn from; each makes two hexadecimal characters. */
const ID_BYTES = 8
/** The least number of digits in the number of a pair id, such as `p01`. */
const PAIR_DIGITS = 2
/** The prefix of a pair id. */
const PAIR_PREFIX = "p"
/** The separator of the reasons of the arms in a `why`. */
const WHY_SEPARATOR = "; "
/** The reasons a session has no part in a pair, to follow its arm. */
const REASON = Object.freeze({
  notRun: "did not run",
  noBuild: "kept no build",
  unchanged: "changed nothing",
})

/** Draws a whole number below `below`, with the system's source of randomness. */
const drawNumber = (below) => randomInt(below)

/** Draws a token of sixteen hexadecimal characters, with the system's source of randomness. */
const drawToken = () => randomBytes(ID_BYTES).toString("hex")

/** Why a session cannot be one of a pair, or nothing when it can. */
function reasonOf(session) {
  if (session?.ran !== true) return REASON.notRun
  if (typeof session.build !== "string" || session.build === "") return REASON.noBuild
  if (!Array.isArray(session.changed) || session.changed.length === 0) return REASON.unchanged
  return undefined
}

/** The indices of the sessions of a task, in ascending order, without a repeat. */
function indicesOf(sessions, task) {
  const indices = sessions.filter((session) => session.task === task).map((session) => session.index)
  return [...new Set(indices)].sort((first, second) => first - second)
}

/** Shuffles a copy of the list, drawing with `random`. */
function shuffled(list, random) {
  const copy = [...list]
  for (let last = copy.length - 1; last > 0; last -= 1) {
    const other = random(last + 1)
    ;[copy[last], copy[other]] = [copy[other], copy[last]]
  }
  return copy
}

/**
 * The blind pairs of a batch and their key. For each task and each index, the build of the arm `full` and the
 * build of the arm `tools` make one pair, when both sessions ran, kept a build and changed at least one file.
 * Which of the two is `a` and the order of the pairs are drawn with `random`; every id is drawn with `token`.
 */
export function blindOf(tasks, sessions, { random = drawNumber, token = drawToken } = {}) {
  const ids = {}
  const left = []
  const candidates = []
  for (const task of tasks) {
    for (const index of indicesOf(sessions, task.id)) {
      const found = Object.fromEntries(
        ARMS.map((arm) => [
          arm,
          sessions.find((one) => one.task === task.id && one.arm === arm && one.index === index),
        ]),
      )
      // `ARMS` has the arm with the skills first, so that a reason names it first when both arms are at fault.
      const why = ARMS.flatMap((arm) => {
        const reason = reasonOf(found[arm])
        return reason === undefined ? [] : [`${arm} ${reason}`]
      })
      if (why.length > 0) left.push({ task: task.id, index, why: why.join(WHY_SEPARATOR) })
      else candidates.push({ task, index })
    }
  }

  const draw = (source) => {
    let id = token()
    while (id in ids) id = token()
    ids[id] = source
    return id
  }
  const starts = new Map()
  const pairs = shuffled(candidates, random).map(({ task, index }, at) => {
    if (!starts.has(task.id)) starts.set(task.id, draw({ task: task.id, start: true }))
    const [first, second] = ARMS.map((arm) => draw({ task: task.id, arm, index }))
    const swap = random(ARMS.length) === 1
    return {
      id: `${PAIR_PREFIX}${String(at + 1).padStart(PAIR_DIGITS, "0")}`,
      task: task.id,
      kind: task.kind,
      language: task.language,
      request: task.request,
      page: task.page,
      start: starts.get(task.id),
      a: swap ? second : first,
      b: swap ? first : second,
    }
  })
  return { blind: { pairs }, key: { ids, left } }
}

/**
 * What a person chose, by arm: for each pair `{ pair, task, index, choice, note }`, `choice` being "full", "tools",
 * "none", or undefined where the pair has no choice yet.
 */
export function chosenOf(blind, key, choices) {
  return blind.pairs.map((pair) => {
    const saved = choices?.[pair.id]
    const source = { a: key.ids[pair.a], b: key.ids[pair.b], none: undefined }
    const choice = saved === undefined ? undefined : saved.choice === "none" ? "none" : source[saved.choice]?.arm
    return {
      pair: pair.id,
      task: pair.task,
      index: key.ids[pair.a].index,
      choice,
      note: saved?.note ?? "",
    }
  })
}
