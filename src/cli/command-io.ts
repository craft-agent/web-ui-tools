import type { EnginePlatform } from "../core"
import type { EntryProfile } from "../entry/profile"

/** The exit codes of a command: it did its work, the work failed, or the command line was wrong. */
export const EXIT_OK = 0
export const EXIT_FAILED = 1
export const EXIT_USAGE = 2

/** What a command needs from its surroundings; `main.ts` wires the process, a test supplies its own. */
export type CommandIo = {
  /** Where the `<envPrefix>_*` settings fall back to. */
  env: Record<string, string | undefined>
  /** The settings' environment prefix and the toolsets; defaults to this package's. */
  profile?: EntryProfile
  /** Receives the answer a command prints. */
  stdout(text: string): void
  /** Receives usage lines, progress and the detail of unexpected errors. */
  stderr(text: string): void
  /** Where the tools are installed: never a call's working tree. */
  ownDir?: string
  /** Stops a running command when it aborts. */
  signal?: AbortSignal
  /** The Node executable this command line runs under, which the engine's driver will run under; absent when the runtime is not Node. */
  node?: string
  /** The machine the engine is installed for; read only by `engine install`. */
  platform?: () => EnginePlatform
}
