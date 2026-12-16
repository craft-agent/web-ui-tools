import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"
import { notRun } from "./check-shared.mjs"
import { firstLine, option } from "./measure-shared.mjs"

/**
 * The corpora the measurements read: other people's pages, fetched at a pinned revision. Each has a `repository` to
 * fetch from, the `revision` (a full commit) to fetch, the `paths` of it to keep, and the `licence` page that tells
 * what may be done with it. The test cases of `act` are the W3C's ACT rules test cases, labelled with the outcome
 * each expects. The other three are pages nobody labelled for a measurement, which an oracle reads: the examples of
 * Bootstrap 3 (`bootstrap3`, the tag v3.4.1), the examples of MDN's learning area for accessibility, forms, layout
 * and document structure (`mdn`), and the test pages of the UK government's audit of accessibility tools, one known
 * failure to a page (`govuk`, the branch `gh-pages`). `pngsuite` is not a page but 175 PNG files made to exercise a
 * decoder (Willem van Schaik's PngSuite, as the `image-png` crate keeps it), 14 of them damaged on purpose (their
 * names begin with `x`), under a licence that allows any use.
 */
export const CORPORA = {
  act: {
    repository: "https://github.com/w3c/wcag-act-rules.git",
    revision: "93c033bb89cb0f41168008c8bea9660d74930db3",
    paths: ["content-assets/wcag-act-rules"],
    licence: "https://act-rules.github.io/pages/license/",
  },
  bootstrap3: {
    repository: "https://github.com/twbs/bootstrap.git",
    revision: "68b0d231a13201eb14acd3dc84e51543d16e5f7e",
    paths: ["docs/examples", "docs/dist", "docs/assets"],
    licence: "https://github.com/twbs/bootstrap/blob/v3.4.1/LICENSE",
  },
  mdn: {
    repository: "https://github.com/mdn/learning-area.git",
    revision: "21973263ba859ff3477919087b488157f9d618a6",
    paths: ["accessibility", "html/forms", "css/css-layout", "html/introduction-to-html", "css/styling-boxes"],
    licence: "https://github.com/mdn/learning-area/blob/21973263ba859ff3477919087b488157f9d618a6/LICENSE",
  },
  govuk: {
    repository: "https://github.com/alphagov/accessibility-tool-audit.git",
    revision: "e9e46115caf55f07a9302a5ee187687870510a09",
    paths: ["tests", "example-pages", "assets"],
    licence:
      "https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/LICENSE",
  },
  pngsuite: {
    repository: "https://github.com/image-rs/image-png.git",
    revision: "6f79aaacd121e63c31290917a93052df807c29ac",
    paths: ["tests/pngsuite"],
    licence:
      "https://github.com/image-rs/image-png/blob/6f79aaacd121e63c31290917a93052df807c29ac/tests/pngsuite/PngSuite.LICENSE",
  },
}

/** The command a person runs to fetch the corpora. */
export const FETCH_COMMAND = "pnpm run measure:fetch"
/** The file a fetch writes last into a corpus's directory; a directory without it is not a fetched corpus. */
export const MARKER = "corpus.json"
/** The flag that names where corpora are kept. */
export const DIR_FLAG = "--corpus-dir"
/** The folders of the corpora under the cache directory. */
const CACHE_PATH = ["web-ui-tools", "corpora"]
/** How many characters of a revision name a corpus's directory. */
const SHORT_REVISION = 12
/** The end of the name of the directory a fetch works in. */
const PARTIAL = ".partial"
/** The error code of a program that cannot be started. */
const NOT_FOUND = "ENOENT"

/** Where corpora are kept: `--corpus-dir`, else the user's cache directory. */
export function corporaRoot(argv, env) {
  const given = option(argv, DIR_FLAG)
  if (given) return resolve(given)
  const cache = env.XDG_CACHE_HOME && isAbsolute(env.XDG_CACHE_HOME) ? env.XDG_CACHE_HOME : join(homedir(), ".cache")
  return join(cache, ...CACHE_PATH)
}

/** The start of a corpus's revision, as a directory's name and a printed line give it. */
export function shortRevision(corpus) {
  return corpus.revision.slice(0, SHORT_REVISION)
}

/** The directory of one corpus under the root, named by the corpus and its revision. */
export function corpusDir(root, name, corpus = CORPORA[name]) {
  return join(root, `${name}-${shortRevision(corpus)}`)
}

/** Whether the marker in the directory can be read and names the corpus's revision. */
export function isFetched(directory, corpus) {
  try {
    return JSON.parse(readFileSync(join(directory, MARKER), "utf8")).revision === corpus.revision
  } catch {
    return false
  }
}

/** Runs git in a directory, quietly and without asking anything, and gives what it printed. */
function git(cwd, args) {
  return execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "advice.detachedHead=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" },
  })
}

/** The first line of what git said on its error stream, else of the error. */
function reasonOf(error) {
  const said = String(error.stderr ?? "").trim() || String(error.message ?? error)
  return firstLine(said)
}

/** Fetches one corpus into the directory; gives `present` when it was there, `fetched` when it is now. */
export function fetchCorpus(name, corpus, directory) {
  if (isFetched(directory, corpus)) return "present"
  const partial = `${directory}${PARTIAL}`
  try {
    rmSync(partial, { recursive: true, force: true })
    mkdirSync(partial, { recursive: true })
    git(partial, ["init", "-q"])
    git(partial, ["remote", "add", "origin", corpus.repository])
    git(partial, ["sparse-checkout", "init", "--cone"])
    git(partial, ["sparse-checkout", "set", ...corpus.paths])
    git(partial, ["fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", corpus.revision])
    git(partial, ["checkout", "-q", "--detach", "FETCH_HEAD"])
    const head = git(partial, ["rev-parse", "HEAD"]).trim()
    if (head !== corpus.revision) throw new Error(`fetched ${head}, not the pinned ${corpus.revision}`)
    rmSync(join(partial, ".git"), { recursive: true, force: true })
    const { repository, revision, paths } = corpus
    writeFileSync(join(partial, MARKER), `${JSON.stringify({ name, repository, revision, paths }, null, 2)}\n`)
    rmSync(directory, { recursive: true, force: true })
    renameSync(partial, directory)
    return "fetched"
  } catch (error) {
    rmSync(partial, { recursive: true, force: true })
    if (error.code === NOT_FOUND) throw Object.assign(new Error("git is not on PATH"), { notRun: true })
    throw new Error(`the corpus ${name} could not be fetched: ${reasonOf(error)}`, { cause: error })
  }
}

/** The directory of a fetched corpus; when it is not fetched, ends the run as not run and names the command. */
export function corpusOrNotRun(argv, env, name) {
  const directory = corpusDir(corporaRoot(argv, env), name)
  if (!isFetched(directory, CORPORA[name])) notRun(`the corpus ${name} is not fetched; run: ${FETCH_COMMAND}`)
  return directory
}
