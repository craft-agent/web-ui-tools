import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { readCalls, recordCall, tempDir, writeExecutable, type FakeCall } from "../../engine/engine.testing"

export { failure, removeTempDirs, tempDir } from "../../engine/engine.testing"
export type { FakeCall } from "../../engine/engine.testing"

/** The directory of the fixtures: what Tesseract printed. */
const FIXTURES = new URL("./fixtures/", import.meta.url)

/** A variable of the test's environment that no program is named for, which must not reach a program. */
export const STRAY_VARIABLE = "OCR_TEST_STRAY"

/** A fake program on disk, and the means to read what it was called with. */
export interface FakeOcr {
  /** The directory that holds the fake. */
  readonly bin: string
  /** The fake's absolute path. */
  readonly path: string
  /** An environment whose PATH finds the fake by `name`, with a stray variable and nothing named for a program. */
  readonly env: Record<string, string>
  calls(): Promise<FakeCall[]>
}

/** The text of a fixture. */
export function fixture(name: string): Promise<string> {
  return readFile(new URL(name, FIXTURES), "utf8")
}

/** The shell command that prints a fixture to standard output. */
export function printFixture(name: string): string {
  return `cat '${new URL(name, FIXTURES).pathname}'`
}

/** A fake program called `name` in a directory of its own, which logs each call and then runs `body`, a shell script. */
export async function fakeOcr(name: string, body: string): Promise<FakeOcr> {
  const bin = join(await tempDir(), "bin")
  await mkdir(bin)
  const path = join(bin, name)
  await writeExecutable(path, `#!/bin/sh\ndir=$(dirname "$0")\n${recordCall("calls")}\n${body}\n`)
  return {
    bin,
    path,
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, [STRAY_VARIABLE]: "leaks" },
    calls: () => readCalls(join(bin, "calls")),
  }
}
