import { describe, expect, test } from "bun:test"
import { DRIVER_PROTOCOL, MAX_TEXT, driverReplySchema } from "../core/page/protocol"
import { fakeDeps, fakeLibrary, fakeRequest, fakeResponse } from "./library.testing"
import { runMain } from "./main"
import { PAGE_URL, driverRequest } from "./request.testing"

const request = (overrides = {}) => JSON.stringify(driverRequest(overrides))

/** Whether the text is exactly one line: some text, then one newline. */
const isOneLine = (text: string) => /^[^\n]+\n$/.test(text)

describe("a request this driver does not read", () => {
  test.each([
    ["text that is not JSON", "this is not json"],
    ["no text at all", ""],
    ["JSON that is no request", "{}"],
    ["a request of another protocol", JSON.stringify({ ...driverRequest(), protocol: DRIVER_PROTOCOL + 1 })],
    ["a request with a key it does not know", JSON.stringify({ ...driverRequest(), extra: true })],
  ])("%s exits 2 with one line and no output", async (_name, stdin) => {
    const result = await runMain({ stdin })
    expect(result.code).toBe(2)
    expect(result.stdout).toBe("")
    expect(isOneLine(result.stderr)).toBe(true)
    expect(result.stderr).toStartWith("driver: the request is not one this driver reads: ")
  })

  test("names where the request is wrong", async () => {
    const result = await runMain({ stdin: request({ page_timeout_ms: 5 }) })
    expect(result.stderr).toContain("page_timeout_ms: ")
  })

  test("is described in no more than the text budget", async () => {
    const result = await runMain({ stdin: JSON.stringify({ ...driverRequest(), ["k".repeat(1_000)]: 1 }) })
    expect(result.code).toBe(2)
    expect(isOneLine(result.stderr)).toBe(true)
    expect(Array.from(result.stderr.trimEnd()).length).toBeLessThanOrEqual(MAX_TEXT)
  })
})

describe("a run that fails", () => {
  test("exits 1 with the first line of the failure and no output", async () => {
    const deps = {
      ...fakeDeps(fakeLibrary()),
      startProxy: async () => {
        throw new Error("the proxy could not start\nlisten EADDRINUSE")
      },
    }
    const result = await runMain({ stdin: request(), deps })
    expect(result).toEqual({ code: 1, stdout: "", stderr: "driver: the proxy could not start\n" })
  })

  test("says what to do when the browser could not set up its sandbox, from a later line of the error", async () => {
    const launchError = new Error(
      "browserType.launch: Target page, context or browser has been closed\n" +
        "Chromium sandboxing failed!\n================================\n" +
        "To avoid the sandboxing issue, do either of the following:\n  - (preferred): Configure your environment to support sandboxing\n  - (alternative): Launch Chromium without sandbox using `chromiumSandbox: false` option\n================================",
    )
    const result = await runMain({ stdin: request(), deps: fakeDeps(fakeLibrary({ launchError })) })
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "driver: the browser could not set up its sandbox. Run it as a user who is not root, and where the system restricts user namespaces (on Ubuntu 23.10 and later, kernel.apparmor_restrict_unprivileged_userns) lift the restriction; or turn on the no_browser_sandbox setting, which starts it without one.\n",
    })
    expect(Array.from(result.stderr.trimEnd()).length).toBeLessThanOrEqual(MAX_TEXT)
  })

  test("keeps the first line of another launch failure", async () => {
    const launchError = new Error("browserType.launch: Executable doesn't exist\nLooked for: /engine/browsers")
    const result = await runMain({ stdin: request(), deps: fakeDeps(fakeLibrary({ launchError })) })
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "driver: browserType.launch: Executable doesn't exist\n",
    })
  })

  test("says so when the engine's directory is not absolute", async () => {
    const result = await runMain({ stdin: request({ engine_dir: "engine" }), deps: fakeDeps(fakeLibrary()) })
    expect(result).toEqual({ code: 1, stdout: "", stderr: "driver: engine_dir must be an absolute path.\n" })
  })

  test("cuts a long failure to the text budget", async () => {
    const deps = {
      ...fakeDeps(fakeLibrary()),
      loadLibrary: () => {
        throw new Error("x".repeat(1_000))
      },
    }
    const result = await runMain({ stdin: request(), deps })
    expect(result.code).toBe(1)
    expect(Array.from(result.stderr.trimEnd()).length).toBe(MAX_TEXT)
  })

  test("exits 1 rather than write a reply the loader would refuse", async () => {
    // A status that is no whole number is nothing the reply's schema lets through.
    const response = fakeResponse(PAGE_URL, 200.5, fakeRequest(PAGE_URL, { navigation: true }))
    const fakes = fakeLibrary({ scripts: { [PAGE_URL]: { response } } })
    const result = await runMain({ stdin: request(), deps: fakeDeps(fakes) })
    expect(result).toEqual({ code: 1, stdout: "", stderr: "driver: the reply was not well formed.\n" })
  })
})

describe("a run that succeeds", () => {
  test("exits 0 with exactly one line of JSON that the loader reads, and nothing else", async () => {
    const result = await runMain({ stdin: request(), deps: fakeDeps(fakeLibrary()) })
    expect(result.code).toBe(0)
    expect(result.stderr).toBe("")
    expect(isOneLine(result.stdout)).toBe(true)
    const reply = driverReplySchema.parse(JSON.parse(result.stdout))
    expect(reply).toMatchObject({ protocol: DRIVER_PROTOCOL, browser_version: "Fake/1.0" })
    expect(reply.loads.map((load) => load.outcome)).toEqual(["loaded"])
  })
})
