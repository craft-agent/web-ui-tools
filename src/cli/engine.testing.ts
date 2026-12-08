import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { enginePaths, type EngineRecord } from "../core"
import { TEST_PLATFORM, engineDirs, fakeEngine, tempDir, type FakeEngine } from "../core/engine/engine.testing"
import { LOCK_FILE, MANIFEST_FILE } from "../core/engine/state"
import type { CliIo } from "./cli"

/** A package directory holding the pin's manifest and lockfile in its `engine` directory. */
export async function ownDirWithPin(): Promise<string> {
  const ownDir = await tempDir()
  await mkdir(join(ownDir, "engine"))
  await writeFile(join(ownDir, "engine", MANIFEST_FILE), '{"name":"pinned-manifest"}\n')
  await writeFile(join(ownDir, "engine", LOCK_FILE), '{"name":"pinned-lock"}\n')
  return ownDir
}

/** A fake engine, a state directory that does not exist yet, and what `engine install` needs from the surroundings. */
export async function installSurroundings(): Promise<{
  fake: FakeEngine
  stateDir: string
  io: Pick<CliIo, "env" | "ownDir" | "node" | "platform">
}> {
  const fake = await fakeEngine()
  const { stateDir } = await engineDirs()
  return {
    fake,
    stateDir,
    io: { env: fake.env, ownDir: await ownDirWithPin(), node: fake.node, platform: () => TEST_PLATFORM },
  }
}

/** Rewrites the record of an installed engine with `change` applied to it. */
export async function changeRecord(stateDir: string, change: (record: EngineRecord) => void): Promise<void> {
  const { record: path } = enginePaths(stateDir)
  const record = JSON.parse(await readFile(path, "utf8")) as EngineRecord
  change(record)
  await writeFile(path, JSON.stringify(record))
}
