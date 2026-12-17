/**
 * Keeps, for each task of the fixture `fixtures/measure/skill-build/`, what sessions of an agent leave when they are
 * given a small static site and a request (give it a look, redesign it, add a motion), with the skills of the package
 * and with its tools alone, so that a person can later compare the two results of a task blind. A session is one run
 * of Claude Code's command for evaluating a plugin, `claude plugin eval`: a session with a home, a configuration and a
 * working directory made for it, which loads a copy of the package and nothing else of a person's. Each task runs in
 * two arms: `full`, the package as it is published, and `tools`, a copy of it without its skills, which keeps the
 * tools. The copies differ from the package in one place: their server is given the state directory, since a run's home
 * is not the person's. Every session starts in a copy of the task's project, which this script serves from the
 * loopback address, and is capped at a number of turns. What each session left is kept: the directory it worked in is
 * copied to `<dir>/builds/<task>/<arm>-<n>`, its trace to `<dir>/traces/`, and every session is written, with the files
 * its build changed, to `<dir>/sessions.json`, after each group of copies. The arm with the skills is also counted by
 * whether the task's skill was loaded. A group none of whose sessions ran ends the batch: sessions that all fail the
 * same way are not worth what they cost. Markdown goes to standard output, progress to standard error. It says nothing
 * of how a build looks, and passes and fails nothing.
 *
 * The sessions are sessions of a model on the account `claude` is signed in to. Without `--yes` the script says how
 * many sessions it would run and runs none: a person agrees to a batch before it runs. A batch can be run in two calls
 * (`--arm full`, then `--arm tools`) into one `--dir`, and a session that `--dir` holds already is never run again: a
 * call that would run one is refused before anything is run.
 *
 * It needs the build (`pnpm run build`), the engine (`engine install`) and Claude Code. The mode flags name the other
 * steps of the measurement, at most one; with none the script runs the batch. `--starts` reads what the page check and
 * the motion probe find on each task's starting project, runs no session and needs no `--dir` and no `--yes`.
 * `--facts` does the same for the start of every task that has a session and for every build the batch kept, and
 * writes `<dir>/facts.json`. `--pairs` pairs the two arms' builds of each task and run that changed a file, blind: it
 * writes `<dir>/blind.json` and `<dir>/key.json`, and is refused while either is there. `--judge` asks a model which of
 * each pair better does what the request asks, runs sessions of a model and so needs `--yes`. `--serve` serves the
 * page a person compares the pairs on, from the loopback address, until Ctrl-C, and keeps their choices in
 * `<dir>/choices.json`. `--report` prints what the person chose, with the arms, and is held back while any pair has no
 * choice, unless `--early` is given.
 *
 * Flags of the batch: `--yes`; `--dir <dir>` where everything is kept, outside the repository (every mode but
 * `--starts` needs it); `--state-dir <dir>`; `--task <text>` to keep the tasks whose id holds the text (the batch and
 * `--starts` read it); `--arm full|tools` to run one arm; `--runs <n>` runs of each task in each arm (default 2);
 * `--turns <n>` the cap of a session (default 60); `--jobs <n>` sessions at once, 1 to 8 (default 4); `--model <id>`
 * in place of a session's default; `--max-cost <usd>` to start no group of copies once the call has cost that much at
 * list price; `--claude <command>` in place of `claude`. Exit 0: counted. 1: broke, or a flag is wrong. 2: not run,
 * since the build, the engine, Claude Code, a file of an earlier step or `--yes` is missing.
 */
import { TASKS } from "./fixtures/measure/skill-build/index.mjs"
import { runBatch } from "./measure-skill-build-batch.mjs"
import { runPairs, runReport, runServe } from "./measure-skill-build-compare.mjs"
import { runFacts, runStarts } from "./measure-skill-build-facts-run.mjs"
import {
  MODE_BATCH,
  MODE_FACTS,
  MODE_JUDGE,
  MODE_PAIRS,
  MODE_REPORT,
  MODE_SERVE,
  MODE_STARTS,
  flagsOf,
} from "./measure-skill-build-flags.mjs"
import { runJudge } from "./measure-skill-build-judge-run.mjs"

/** The function that runs each mode, by the mode's name. */
const RUNNERS = {
  [MODE_BATCH]: runBatch,
  [MODE_JUDGE]: runJudge,
  [MODE_STARTS]: runStarts,
  [MODE_FACTS]: runFacts,
  [MODE_PAIRS]: runPairs,
  [MODE_SERVE]: runServe,
  [MODE_REPORT]: runReport,
}

/** The flags the run was given. */
const argv = process.argv.slice(2)
const flags = flagsOf(argv, TASKS)

await RUNNERS[flags.mode](flags, argv)
