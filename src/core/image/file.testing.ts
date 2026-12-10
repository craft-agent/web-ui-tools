import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { IMAGE_DIRS_OPTION, type ReadableContext } from "../readable"

/** A set of temporary directories and the context that treats some of them as readable. */
export interface World {
  /** The real path of the directory that holds the others. */
  readonly root: string
  /** The context: `cwd`, `out` and `extra` are readable, `state` and `own` are the tools' own, `elsewhere` is none of them. */
  readonly ctx: ReadableContext
  /** The path of `names` under the root. */
  at(...names: string[]): string
  /** Removes the directories. */
  dispose(): void
}

/** The directories a world holds, each with a `sub` directory in it. */
const DIRECTORIES = ["cwd", "out", "extra", "state", "own", "elsewhere"]

/** Makes the temporary directories of a world. */
export function makeWorld(): World {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "image-file-")))
  const at = (...names: string[]): string => join(root, ...names)
  for (const name of DIRECTORIES) mkdirSync(at(name, "sub"), { recursive: true })
  return {
    root,
    at,
    ctx: {
      cwd: at("cwd"),
      outputDir: at("out"),
      stateDir: at("state"),
      ownDir: at("own"),
      options: { [IMAGE_DIRS_OPTION]: [at("extra")] },
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  }
}

/** The bytes of a file of the fixture directory. */
export function fixtureBytes(name: string): Uint8Array {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url))
}
