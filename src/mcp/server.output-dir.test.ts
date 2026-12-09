import { afterEach, describe, expect, test } from "bun:test"
import { OUTPUT_ID, outputSpec } from "../entry/options.testing"
import { parseSettings } from "../entry/settings"
import { call, connect, runCleanups, settings } from "./testing"

afterEach(runCleanups)

describe("output directory", () => {
  test("a call's context carries the output directory of the settings", async () => {
    const { client } = await connect([outputSpec], settings({ output_dir: "/settings/out" }))
    expect((await call(client, OUTPUT_ID)).structuredContent).toEqual({ output_dir: "/settings/out" })
  })

  test("the output directory comes from the command line of the server", async () => {
    const profile = {
      name: "demo-tools",
      envPrefix: "DEMO",
      toolsets: { names: ["alpha"], defaults: ["alpha"] },
      options: { output_dir: "path" } as const,
    }
    const entry = parseSettings(["--output-dir", "/flag/out"], { DEMO_OUTPUT_DIR: "/env/out" }, profile)
    const { client } = await connect([outputSpec], entry)
    expect((await call(client, OUTPUT_ID)).structuredContent).toEqual({ output_dir: "/flag/out" })
  })
})
