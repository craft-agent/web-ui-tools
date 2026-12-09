import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { OUTPUT_ID, outputSpec } from "../entry/options.testing"
import { EXIT_OK, EXIT_USAGE } from "./cli"
import { PROFILE, cli, json } from "./testing"

const HOME = "/home/someone"
const COMMANDS = ["run", "target"]
const ARGV = ["run", OUTPUT_ID, "--cwd", "/work/project"]

describe("command-line output directory", () => {
  test("run gives the tool the default under the profile's name", async () => {
    const run = await cli(ARGV, "", { specs: [outputSpec], env: { HOME } })
    expect(run.code).toBe(EXIT_OK)
    expect(json(run)).toEqual({ result: { output_dir: join(HOME, "Downloads", PROFILE.name) } })
  })

  test("run follows the environment variable, and the flag beats it", async () => {
    const env = { HOME, DEMO_OUTPUT_DIR: "/env/out" }
    expect(json(await cli(ARGV, "", { specs: [outputSpec], env })).result.output_dir).toBe("/env/out")
    const flag = await cli([...ARGV, "--output-dir", "/flag/out"], "", { specs: [outputSpec], env })
    expect(json(flag).result.output_dir).toBe("/flag/out")
  })

  test("run and target refuse a relative output directory", async () => {
    for (const command of COMMANDS) {
      const run = await cli([command, OUTPUT_ID, "--cwd", "/work/project", "--output-dir", "relative"], "", {
        specs: [outputSpec],
        env: { HOME },
      })
      expect(run.code).toBe(EXIT_USAGE)
      expect(run.stderr).toContain("--output-dir must be an absolute path")
    }
  })

  test("target accepts the flag", async () => {
    const target = await cli(["target", OUTPUT_ID, "--cwd", "/work/project", "--output-dir", "/flag/out"], "", {
      specs: [outputSpec],
      env: { HOME },
    })
    expect(target.code).toBe(EXIT_OK)
  })
})
