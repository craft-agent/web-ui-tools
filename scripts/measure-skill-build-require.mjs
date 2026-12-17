import { join } from "node:path"
import { notRun } from "./check-shared.mjs"
import { BLIND_FILE, KEY_FILE, SESSIONS_FILE, readKept, readSessions } from "./measure-skill-build-collect.mjs"
import { MODE_PAIRS, modeFlag } from "./measure-skill-build-flags.mjs"

/** The sessions file of `dir`, or the end of the run as not run when there is none: the batch is what to run first. */
export function requireSessions(dir) {
  const held = readSessions(dir)
  if (held === undefined) notRun(`${join(dir, SESSIONS_FILE)} is missing; run the batch first, with --dir ${dir} --yes`)
  return held
}

/** The files `blind.json` and `key.json` of `dir`, or the end of the run as not run when either is missing. */
export function requirePairs(dir) {
  const blind = readKept(dir, BLIND_FILE)
  const key = readKept(dir, KEY_FILE)
  if (blind === undefined || key === undefined) {
    notRun(`${BLIND_FILE} or ${KEY_FILE} is missing in ${dir}; run ${modeFlag(MODE_PAIRS)} first`)
  }
  return { blind, key }
}
