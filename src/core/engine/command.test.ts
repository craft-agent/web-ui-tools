import { expect, test } from "bun:test"
import { engineInstallCommand } from "./command"

test("names the command line, the install and the state directory", () => {
  expect(engineInstallCommand("demo-cli", "/home/me/.local/state/demo")).toBe(
    "'demo-cli' engine install --state-dir '/home/me/.local/state/demo'",
  )
})

test("keeps a path with a space one word", () => {
  expect(engineInstallCommand("demo-cli", "/home/me/my state")).toBe(
    "'demo-cli' engine install --state-dir '/home/me/my state'",
  )
})

test("writes a single quote of the path as '\\''", () => {
  expect(engineInstallCommand("demo-cli", "/home/o'brien/state")).toBe(
    "'demo-cli' engine install --state-dir '/home/o'\\''brien/state'",
  )
})
