import { cpSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { ARM_FULL, ARM_TOOLS } from "./measure-skill-follow-session.mjs"
import { dropSkills, giveStateDir } from "./measure-skill-package.mjs"

/** The directory of the run that is the state directory of the copies without the engine, which is empty. */
const NO_ENGINE_STATE_DIR = "no-engine-state"

/** The groups of copies, in the order they run: each arm with the engine, then each arm without it. */
export const COPY_GROUPS = [
  { arm: ARM_FULL, engine: true },
  { arm: ARM_TOOLS, engine: true },
  { arm: ARM_FULL, engine: false },
  { arm: ARM_TOOLS, engine: false },
]

/** The name of a group of copies, as the progress lines give it. */
export const groupName = ({ arm, engine }) => (engine ? arm : `${arm}, no engine`)

/** The name of a group's copy and of its files in the run's directory. */
export const groupKey = ({ arm, engine }) => `${arm}-${engine ? "engine" : "no-engine"}`

/**
 * The function that gives the copy of the package for a group of `COPY_GROUPS`, made when a group first needs one and
 * the same one after. The copies are made in `runDir` from `pristine`, the package as it is unpacked, which is not
 * changed. A copy is given the state directory `state`, or, for a group without the engine, an empty directory of the
 * run, so that every check comes back as not run. A copy of the arm without the skills has its skills removed.
 */
export function copiesOf({ runDir, pristine, state }) {
  /** The copies made so far, by the key of the group. */
  const copies = new Map()
  return (group) => {
    const key = groupKey(group)
    if (!copies.has(key)) {
      const copy = join(runDir, key)
      const noEngineState = join(runDir, NO_ENGINE_STATE_DIR)
      if (!group.engine) mkdirSync(noEngineState, { recursive: true })
      cpSync(pristine, copy, { recursive: true })
      giveStateDir(copy, group.engine ? state : noEngineState)
      if (group.arm === ARM_TOOLS) dropSkills(copy)
      copies.set(key, copy)
    }
    return copies.get(key)
  }
}
