import { readFile } from "node:fs/promises"
import { isReadableFile, type EnginePaths } from "../engine/state"
import { ToolError } from "../errors"

/** What the request check stands in with for the text of each source, which is read only once the engine is known to be ready. */
const PLACEHOLDER_SOURCE = "-"

/** The scripts of the engine a step may name. */
export type EngineSource = "rules"

/** The file of the engine that each source is. */
const SOURCE_FILES: Record<EngineSource, (paths: EnginePaths) => string> = {
  rules: (paths) => paths.rulesScript,
}

/** Whether a name a step gave is one of the engine's sources. */
export function isEngineSource(name: string): name is EngineSource {
  return Object.hasOwn(SOURCE_FILES, name)
}

/** The text of each named source, read from the engine's files; throws a ToolError `upstream_error` for one that cannot be read or holds nothing. */
export async function readSources(
  names: readonly EngineSource[],
  paths: EnginePaths,
  command: string,
): Promise<Record<string, string>> {
  const texts: Record<string, string> = {}
  for (const name of names) {
    const file = SOURCE_FILES[name](paths)
    let text = ""
    try {
      // Only a regular file is read: a directory or a pipe in its place gives no text, and reading one may never end.
      if (await isReadableFile(file)) text = await readFile(file, "utf8")
    } catch {
      // Reported below, the same way as an empty file.
    }
    if (text === "") {
      throw new ToolError(
        "upstream_error",
        `The engine's ${name} could not be read. Install the engine again: ${command}.`,
        { details: { source: name, command } },
      )
    }
    texts[name] = text
  }
  return texts
}

/** A text for each named source, standing in for the real one when only the request's shape is checked. */
export function placeholderSources(names: readonly EngineSource[] | undefined): Record<string, string> {
  return Object.fromEntries((names ?? []).map((name) => [name, PLACEHOLDER_SOURCE]))
}
