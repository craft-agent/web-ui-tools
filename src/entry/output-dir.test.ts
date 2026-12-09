import { describe, expect, test } from "bun:test"
import { homedir } from "node:os"
import { join } from "node:path"
import { defaultOutputDir, outputDirContext, outputDirSettings } from "./output-dir"
import { parseSettings, parseTargetSettings, parseToolSettings, settingsFromOptions } from "./settings"
import { DEFAULT_OUTPUT, failure, profile } from "./settings.testing"

const HOME = "/home/someone"
const DEFAULT_IN_HOME = join(HOME, "Downloads", profile.name)

describe("the output_dir setting", () => {
  test("defaults to the profile's name under the user's Downloads", () => {
    expect(parseSettings([], {}, profile).output_dir).toBe(DEFAULT_OUTPUT.output_dir)
    expect(DEFAULT_OUTPUT.output_dir).toBe(join(homedir(), "Downloads", profile.name))
  })

  test("defaults under an absolute HOME and ignores a relative one", () => {
    expect(parseSettings([], { HOME }, profile).output_dir).toBe(DEFAULT_IN_HOME)
    expect(defaultOutputDir({ HOME: "relative" }, profile)).toBe(join(homedir(), "Downloads", profile.name))
  })

  test("a flag names it, expanding ~ and beating the environment", () => {
    const env = { HOME, DEMO_OUTPUT_DIR: "/env/out" }
    expect(parseSettings(["--output-dir", "/flag/out"], env, profile).output_dir).toBe("/flag/out")
    expect(parseSettings(["--output-dir=~/mine"], env, profile).output_dir).toBe(join(HOME, "mine"))
    expect(parseSettings([], env, profile).output_dir).toBe("/env/out")
  })

  test("a blank value is unset", () => {
    expect(parseSettings([], { HOME, DEMO_OUTPUT_DIR: " " }, profile).output_dir).toBe(DEFAULT_IN_HOME)
  })

  test("a relative value is invalid_argument", () => {
    expect(failure(() => parseSettings(["--output-dir", "relative"], {}, profile)).message).toContain("--output-dir")
    expect(failure(() => parseSettings([], { DEMO_OUTPUT_DIR: "relative" }, profile)).message).toContain(
      "DEMO_OUTPUT_DIR",
    )
    expect(failure(() => settingsFromOptions({ output_dir: "relative" }, {}, profile)).message).toContain("output_dir")
  })

  test("the tool and target commands read it too", () => {
    expect(parseToolSettings(["--output-dir", "/flag/out"], {}, profile).output_dir).toBe("/flag/out")
    expect(parseTargetSettings(["--output-dir", "/flag/out"], {}, profile).output_dir).toBe("/flag/out")
    expect(parseTargetSettings([], { HOME }, profile).output_dir).toBe(DEFAULT_IN_HOME)
  })

  test("a plugin option names it, expanding ~ and beating the environment", () => {
    const env = { HOME, DEMO_OUTPUT_DIR: "/env/out" }
    expect(settingsFromOptions({ output_dir: "/option/out" }, env, profile).output_dir).toBe("/option/out")
    expect(settingsFromOptions({ output_dir: "~/mine" }, env, profile).output_dir).toBe(join(HOME, "mine"))
    expect(settingsFromOptions({}, env, profile).output_dir).toBe("/env/out")
    expect(settingsFromOptions(undefined, { HOME }, profile).output_dir).toBe(DEFAULT_IN_HOME)
  })

  test("does not move the state directory", () => {
    const state = parseSettings([], { HOME }, profile).state_dir
    expect(parseSettings(["--output-dir", "/flag/out"], { HOME }, profile).state_dir).toBe(state)
  })

  test("resolves from the options and hands the context field over", () => {
    expect(outputDirSettings({ output_dir: "/given" }, { HOME }, profile)).toEqual({ output_dir: "/given" })
    expect(outputDirSettings({}, { HOME }, profile)).toEqual({ output_dir: DEFAULT_IN_HOME })
    expect(outputDirContext({ output_dir: "/given" })).toEqual({ outputDir: "/given" })
  })
})
