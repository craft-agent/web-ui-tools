import { afterAll, describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { findPrograms } from "./check-capture-video.mjs"

/** Two directories of a PATH, the first of which holds nothing that can be run. */
const [first, second] = ["first", "second"].map((name) => mkdtempSync(join(tmpdir(), `check-capture-video-${name}-`)))
const env = { PATH: [first, second].join(delimiter) }

/** Writes a file under a directory, one that can be executed or one that cannot. */
function file(directory, name, executable) {
  writeFileSync(join(directory, name), "")
  chmodSync(join(directory, name), executable ? 0o755 : 0o644)
}

afterAll(() => {
  for (const directory of [first, second]) rmSync(directory, { recursive: true, force: true })
})

describe("the programs of the encode", () => {
  test("are found as files that can be executed, in the order of PATH", () => {
    file(first, "ffmpeg", false)
    mkdirSync(join(first, "ffprobe"))
    file(second, "ffmpeg", true)
    expect(findPrograms(env)).toEqual({ ffmpeg: join(second, "ffmpeg"), ffprobe: undefined })
    file(second, "ffprobe", true)
    expect(findPrograms(env)).toEqual({ ffmpeg: join(second, "ffmpeg"), ffprobe: join(second, "ffprobe") })
    file(first, "ffmpeg", true)
    expect(findPrograms(env).ffmpeg).toBe(join(first, "ffmpeg"))
  })

  test("are nothing where PATH holds neither, or is not set", () => {
    for (const none of [{ PATH: join(first, "nowhere") }, { PATH: "" }, {}])
      expect(findPrograms(none)).toEqual({ ffmpeg: undefined, ffprobe: undefined })
  })
})
