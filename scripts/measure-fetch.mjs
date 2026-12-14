/**
 * Fetches the corpora the measurements read, each at its pinned revision, into the directory `--corpus-dir` names,
 * else the user's cache directory: `node scripts/measure-fetch.mjs [--corpus-dir <dir>] [name…]`. With no name it
 * fetches every corpus. A corpus already there is left as it is. It is the one script of the measurements that
 * reaches the network. Exit 0: every corpus is there. 1: a name is unknown, or a fetch failed. 2: not run, since git
 * is missing.
 */
import { EXIT_FAILED, notRun } from "./check-shared.mjs"
import { CORPORA, DIR_FLAG, corporaRoot, corpusDir, fetchCorpus, shortRevision } from "./measure-corpora.mjs"
import { firstLine } from "./measure-shared.mjs"

/** What each outcome of a fetch is told as. */
const TOLD = { present: "already at", fetched: "fetched" }
/** The word a line of a corpus that is there begins with, as wide as the one of a failed one. */
const OK = "ok    "

const argv = process.argv.slice(2)
const names = argv.filter((one, at) => !one.startsWith("--") && argv[at - 1] !== DIR_FLAG)
const unknown = names.filter((name) => !Object.hasOwn(CORPORA, name))
if (unknown.length > 0) {
  console.error(`unknown corpus: ${unknown.join(", ")}; known: ${Object.keys(CORPORA).join(", ")}`)
  process.exit(EXIT_FAILED)
}

const root = corporaRoot(argv, process.env)
let failed = false
for (const name of names.length > 0 ? names : Object.keys(CORPORA)) {
  const corpus = CORPORA[name]
  const directory = corpusDir(root, name)
  try {
    const outcome = fetchCorpus(name, corpus, directory)
    const preposition = outcome === "present" ? "in" : "into"
    console.log(`${OK} ${name}: ${TOLD[outcome]} ${shortRevision(corpus)} ${preposition} ${directory}`)
  } catch (error) {
    if (error.notRun) notRun(error.message)
    console.log(`FAILED ${name}: ${firstLine(error.message)}`)
    failed = true
  }
}
if (failed) process.exitCode = EXIT_FAILED
