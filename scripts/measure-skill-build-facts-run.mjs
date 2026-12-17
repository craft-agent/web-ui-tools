import { join } from "node:path"
import { CLI_FILE, stateDir } from "./check-shared.mjs"
import { PROJECTS } from "./fixtures/measure/skill-build/index.mjs"
import { openBrowser } from "./measure-load.mjs"
import { pool } from "./measure-shared.mjs"
import { BUILDS_DIR, FACTS_FILE, writeKept } from "./measure-skill-build-collect.mjs"
import { checkOf } from "./measure-skill-build-facts.mjs"
import { motionOf } from "./measure-skill-build-motion.mjs"
import { factsText, startsText } from "./measure-skill-build-print.mjs"
import { requireSessions } from "./measure-skill-build-require.mjs"
import { ENGINE_DIR } from "./measure-skill-build-run.mjs"
import { progress, requireBuild } from "./measure-skill-run.mjs"

/** How many directories are checked at once. */
const CHECK_JOBS = 3

/**
 * What the page check and the motion probe find in each directory of `items`, `[{ directory, task }]`, in the items'
 * order, as `[Facts]`. A directory is checked once for its page however many items name it, a few checks at once; the
 * probes of the tasks that have one then run one after another on one browser, which is opened for them only and
 * closed at the end, also on an error. A browser that does not open makes each probe not run, with its reason.
 */
async function factsOfItems(items, state) {
  const checked = new Map()
  const checkOnce = ({ directory, task }) => {
    const key = join(directory, task.page)
    if (!checked.has(key)) checked.set(key, checkOf(directory, task.page, { cli: CLI_FILE, stateDir: state }))
    return checked.get(key)
  }
  const checks = await pool(items, CHECK_JOBS, async (item) => {
    const check = await checkOnce(item)
    progress(`check: ${item.label}`)
    return check
  })
  const facts = items.map((_, at) => ({ check: checks[at] }))
  const probed = items.filter((item) => item.task.probe !== undefined)
  if (probed.length === 0) return facts
  let opened
  let refusal
  try {
    opened = await openBrowser(join(state, ENGINE_DIR))
  } catch (error) {
    refusal = error.message
  }
  try {
    for (const [at, item] of items.entries()) {
      const { directory, task } = item
      if (task.probe === undefined) continue
      facts[at].motion =
        opened === undefined ? { notRun: refusal } : await motionOf(opened.browser, directory, task.page, task.probe)
      progress(`motion: ${item.label}`)
    }
  } finally {
    await opened?.browser.close()
  }
  return facts
}

/** The directory a task starts in, as an item of `factsOfItems`. */
const startItem = (task) => ({ directory: join(PROJECTS, task.project), task, label: `start of ${task.id}` })

/** `--starts`: what the page check and the motion probe find on the starting project of each task `--task` keeps. */
export async function runStarts(flags, argv) {
  requireBuild()
  const items = flags.tasks.map(startItem)
  const found = await factsOfItems(items, stateDir(argv, process.env))
  console.log(startsText(items.map((item, at) => ({ task: item.task, ...found[at] }))))
}

/** `--facts`: the facts of every task's start and every kept build, written whole to `facts.json`. */
export async function runFacts(flags, argv) {
  const { dir } = flags
  const held = requireSessions(dir)
  requireBuild()
  const tasks = held.tasks.filter((task) => held.sessions.some((session) => session.task === task.id))
  const built = held.sessions.filter((session) => session.build !== undefined)
  const items = [
    ...tasks.map(startItem),
    ...built.map((session) => ({
      directory: join(dir, BUILDS_DIR, session.build),
      task: tasks.find((task) => task.id === session.task),
      label: session.build,
    })),
  ]
  const found = await factsOfItems(items, stateDir(argv, process.env))
  const kept = { starts: {}, builds: {} }
  for (const [at, task] of tasks.entries()) kept.starts[task.id] = found[at]
  for (const [at, session] of built.entries()) kept.builds[session.build] = found[tasks.length + at]
  writeKept(dir, FACTS_FILE, kept)
  progress(`wrote ${join(dir, FACTS_FILE)}`)
  console.log(factsText({ tasks, sessions: held.sessions, facts: kept }))
}
