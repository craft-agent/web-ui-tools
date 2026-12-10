import { randomBytes } from "node:crypto"
import { constants } from "node:fs"
import { chmod, copyFile, link, open, unlink, writeFile, type FileHandle } from "node:fs/promises"
import { join } from "node:path"
import { ToolError } from "../errors"

/** The mode of every file this tool makes: a screenshot can show whatever a page holds. */
const FILE_MODE = 0o600
/** How many random bytes name a temporary file, so two writes never share one. */
const TEMPORARY_BYTES = 8

/**
 * Gives a file its final name in `dir` without ever overwriting: `fill` writes
 * the content under a hidden temporary name (which it must create exclusively),
 * and a hard link, which fails where the name is taken, gives it the final one.
 * The temporary name is removed either way. Throws `internal_error`, with no
 * path in its message, when the file could not be saved.
 */
async function placeNew(dir: string, name: string, fill: (temporary: string) => Promise<void>): Promise<void> {
  const temporary = join(dir, `.${randomBytes(TEMPORARY_BYTES).toString("hex")}.part`)
  try {
    await fill(temporary)
    await link(temporary, join(dir, name))
  } catch (cause) {
    throw new ToolError("internal_error", "The file could not be saved to the output directory.", { cause })
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

/** Saves a copy of the file at `source` as `name` in `dir`, mode 600, overwriting nothing. */
export function placeCopy(dir: string, name: string, source: string): Promise<void> {
  return placeNew(dir, name, async (temporary) => {
    await copyFile(source, temporary, constants.COPYFILE_EXCL)
    await chmod(temporary, FILE_MODE)
  })
}

/**
 * Saves a file `fill` writes as `name` in `dir`, mode 600, overwriting nothing. `fill` gets the file's handle, open
 * for writing, and the handle is closed however it ends.
 */
export function placeWritten(dir: string, name: string, fill: (file: FileHandle) => Promise<void>): Promise<void> {
  return placeNew(dir, name, async (temporary) => {
    const file = await open(temporary, "wx", FILE_MODE)
    try {
      await fill(file)
    } finally {
      await file.close()
    }
  })
}

/** Saves `text` as `name` in `dir`, mode 600, overwriting nothing. */
export function placeText(dir: string, name: string, text: string): Promise<void> {
  return placeNew(dir, name, (temporary) => writeFile(temporary, text, { flag: "wx", mode: FILE_MODE }))
}
