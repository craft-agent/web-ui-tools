import { join } from "node:path"
import type { ToolOptions } from "../core"
import type { EntryProfile } from "./profile"
import { homeOf, type Environment } from "./state-dir"

/** The name of the output directory setting among the package's own options. */
export const OUTPUT_DIR_OPTION = "output_dir"

/** The folder of the home directory where a person looks for what a tool saved. */
const DOWNLOADS_DIR_NAME = "Downloads"

/** Where the tools that save put their files, resolved. */
export type OutputDirSettings = { output_dir: string }

/** The part of a call's context that the output directory setting gives. */
export type OutputDirContext = { outputDir: string }

/** The output directory when no setting names one: `<home>/Downloads/<name>`. */
export function defaultOutputDir(env: Environment, profile: EntryProfile): string {
  return join(homeOf(env), DOWNLOADS_DIR_NAME, profile.name)
}

/** Hands the output directory setting to a tool as the context field it becomes. */
export function outputDirContext(settings: OutputDirSettings): OutputDirContext {
  return { outputDir: settings.output_dir }
}

/**
 * Resolves the `output_dir` setting from the tool options the parsers read,
 * filling in the default when it is unset. Creates nothing and checks no real path.
 */
export function outputDirSettings(options: ToolOptions, env: Environment, profile: EntryProfile): OutputDirSettings {
  const given = options[OUTPUT_DIR_OPTION]
  return { output_dir: typeof given === "string" ? given : defaultOutputDir(env, profile) }
}
