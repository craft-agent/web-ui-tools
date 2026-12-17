import { existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { listen } from "./check-shared.mjs"
import { PROJECTS, TASKS } from "./fixtures/measure/skill-build/index.mjs"
import { blindOf, chosenOf } from "./measure-skill-build-blind.mjs"
import { BLIND_FILE, FACTS_FILE, KEY_FILE, readKept, writeKept } from "./measure-skill-build-collect.mjs"
import { JUDGE_FILE } from "./measure-skill-build-judge.mjs"
import { heldBackText, pairsText, reportText } from "./measure-skill-build-print.mjs"
import { requirePairs, requireSessions } from "./measure-skill-build-require.mjs"
import { CHOICES_FILE, buildsServer, compareServer } from "./measure-skill-build-serve.mjs"
import { HOST } from "./measure-skill-serve.mjs"
import { usage } from "./measure-skill-run.mjs"

/** The files a draw of the pairs writes or a person's choices go to: all go when the pairs are drawn again. */
const DRAWN_FILES = [BLIND_FILE, KEY_FILE, CHOICES_FILE]
/** The page a person compares the pairs on. */
const PAGE_FILE = fileURLToPath(new URL("measure-skill-build-page.html", import.meta.url))

/** `--pairs`: draws the blind pairs and their key, and writes them; refused while an earlier draw is there. */
export function runPairs(flags) {
  const { dir } = flags
  const held = requireSessions(dir)
  const drawn = DRAWN_FILES.filter((name) => existsSync(join(dir, name)))
  if (drawn.length > 0) {
    usage(`${drawn.join(", ")} already in ${dir}; to draw again, remove ${DRAWN_FILES.join(", ")} from it`)
  }
  const { blind, key } = blindOf(held.tasks, held.sessions)
  writeKept(dir, BLIND_FILE, blind)
  writeKept(dir, KEY_FILE, key)
  console.log(pairsText({ blind, key }))
}

/** `--serve`: serves the builds and the page to compare them on until a signal, and closes both servers. */
export async function runServe(flags) {
  const { dir } = flags
  requireSessions(dir)
  const { blind, key } = requirePairs(dir)
  const builds = buildsServer({ dir, projects: PROJECTS, blind, key })
  const compare = compareServer({
    dir,
    pageFile: PAGE_FILE,
    blind,
    buildsOrigin: `http://${HOST}:${await listen(builds)}`,
    translations: Object.fromEntries(
      TASKS.filter((task) => task.translations).map((task) => [task.id, task.translations]),
    ),
  })
  const address = `http://${HOST}:${await listen(compare)}/`
  const ids = new Set(blind.pairs.map((pair) => pair.id))
  const chosen = Object.keys(readKept(dir, CHOICES_FILE) ?? {}).filter((id) => ids.has(id)).length
  console.log(`${chosen} of ${blind.pairs.length} pairs have a choice already.`)
  console.log(`Compare the pairs at ${address}`)
  console.log("Ctrl-C stops it.")
  await new Promise((done) => {
    process.once("SIGINT", done)
    process.once("SIGTERM", done)
  })
  for (const server of [compare, builds]) {
    server.closeAllConnections()
    server.close()
  }
}

/** `--report`: what the person chose, with the arms; held back while any pair has no choice, unless `--early`. */
export function runReport(flags) {
  const { dir, early } = flags
  const held = requireSessions(dir)
  const { blind, key } = requirePairs(dir)
  const choices = readKept(dir, CHOICES_FILE)
  const pending = chosenOf(blind, key, choices).filter((one) => one.choice === undefined).length
  if (pending > 0 && !early) {
    console.log(heldBackText(pending, blind.pairs.length))
    return
  }
  const { claude, plugin, skills, runs, turns, sessions } = held
  console.log(
    reportText({
      claude,
      plugin,
      skills,
      runs,
      turns,
      sessions,
      tasks: held.tasks.filter((task) => sessions.some((session) => session.task === task.id)),
      blind,
      key,
      facts: readKept(dir, FACTS_FILE),
      choices,
      judge: readKept(dir, JUDGE_FILE),
    }),
  )
}
