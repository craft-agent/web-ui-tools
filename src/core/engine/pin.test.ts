import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { LIBRARY_NAME, LIBRARY_VERSION } from "./pin"

type LockedPackage = { version?: string; integrity?: string; resolved?: string }
type PackageFile = {
  dependencies?: Record<string, string>
  packages?: Record<string, LockedPackage>
}

async function readEngineJson(name: string): Promise<PackageFile> {
  return JSON.parse(await readFile(new URL(`../../../engine/${name}`, import.meta.url), "utf8")) as PackageFile
}

describe("the pin", () => {
  test("the manifest names the library at the pinned version and nothing else", async () => {
    expect((await readEngineJson("package.json")).dependencies).toEqual({ [LIBRARY_NAME]: LIBRARY_VERSION })
  })

  test("the lockfile holds the library alone, at the pinned version, with a registry hash", async () => {
    const { packages = {} } = await readEngineJson("package-lock.json")
    expect(Object.keys(packages).sort()).toEqual(["", `node_modules/${LIBRARY_NAME}`])
    const locked = packages[`node_modules/${LIBRARY_NAME}`]
    expect(locked?.version).toBe(LIBRARY_VERSION)
    expect(locked?.integrity).toStartWith("sha512-")
    expect(locked?.resolved).toStartWith("https://registry.npmjs.org/")
  })
})
