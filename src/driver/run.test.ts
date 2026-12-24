import { describe, expect, test } from "bun:test"
import { isToolError } from "../core/errors"
import { DRIVER_PROTOCOL } from "../core/page/protocol"
import { LAUNCH_ARGS } from "./library"
import { fakeClock, fakeDeps, fakeLibrary } from "./library.testing"
import { NEXT, OWN_LOAD, answers, arrives, begins, next, step } from "./navigation.testing"
import { PAGE_URL, driverLoad, driverRequest } from "./request.testing"
import { runDriver } from "./run"

describe("the browser it starts", () => {
  test("is headless, goes through the proxy on the loopback address and bypasses nothing", async () => {
    const fakes = fakeLibrary()
    await runDriver(driverRequest(), fakeDeps(fakes))
    expect(fakes.launches).toHaveLength(1)
    const [launch] = fakes.launches
    expect(launch.headless).toBe(true)
    expect(launch.proxy).toEqual({ server: `http://127.0.0.1:${fakes.proxy.port}` })
    expect(launch.proxy).not.toHaveProperty("bypass")
  })

  test("is started with the arguments that leave nothing to go around the proxy", async () => {
    const fakes = fakeLibrary()
    await runDriver(driverRequest(), fakeDeps(fakes))
    const [{ args }] = fakes.launches
    expect(args).toContain("--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1")
    expect(args).toContain("--disable-quic")
    expect(args).toContain("--no-pings")
    expect(args).toContain("--force-webrtc-ip-handling-policy=disable_non_proxied_udp")
    expect(args).toEqual([...LAUNCH_ARGS])
  })

  test.each([true, false])("is started with chromiumSandbox %p when the request says sandbox %p", async (sandbox) => {
    const fakes = fakeLibrary()
    await runDriver(driverRequest({ sandbox }), fakeDeps(fakes))
    expect(fakes.launches.map((launch) => launch.chromiumSandbox)).toEqual([sandbox])
  })

  test("comes from the library of the engine's directory", async () => {
    const fakes = fakeLibrary()
    const asked: string[] = []
    const deps = { ...fakeDeps(fakes), loadLibrary: (dir: string) => (asked.push(dir), fakes.library) }
    await runDriver(driverRequest({ engine_dir: "/state/engine" }), deps)
    expect(asked).toEqual(["/state/engine"])
  })
})

describe("the loads", () => {
  test("run in the request's order, each in a fresh context that is closed before the next", async () => {
    const fakes = fakeLibrary({ refusals: [[], []] })
    const loads = ["a", "b", "c"].map((id) => driverLoad({ id, url: `http://localhost/${id}` }))
    const reply = await runDriver(driverRequest({ loads }), fakeDeps(fakes))
    expect(reply.loads.map((load) => load.id)).toEqual(["a", "b", "c"])
    expect(fakes.browser.contexts).toHaveLength(3)
    expect(fakes.browser.contexts.map((context) => context.pages[0].gotos[0].url)).toEqual([
      "http://localhost/a",
      "http://localhost/b",
      "http://localhost/c",
    ])
    expect(fakes.browser.contexts.every((context) => context.closed)).toBe(true)
    expect(fakes.log.slice(0, 6)).toEqual([
      "context closed",
      "refused taken",
      "context closed",
      "refused taken",
      "context closed",
      "refused taken",
    ])
  })

  test("go on after one whose page went to another document while a step of it was never answered", async () => {
    const fakes = fakeLibrary({
      scripts: {
        [PAGE_URL]: {
          events: OWN_LOAD,
          evaluating: () => [begins, answers(next), arrives(NEXT)],
          evaluate: () => new Promise(() => {}),
        },
      },
    })
    const loads = [driverLoad({ id: "left", steps: [step] }), driverLoad({ id: "next", url: "http://localhost/next" })]
    const reply = await runDriver(driverRequest({ loads }), fakeDeps(fakes))
    expect(reply.loads.map((load) => load.outcome)).toEqual(["navigated", "loaded"])
  })

  test("are answered with the protocol, the browser's version and one reply each", async () => {
    const fakes = fakeLibrary({ version: "Headless/9.9" })
    const reply = await runDriver(driverRequest(), fakeDeps(fakes))
    expect(reply).toMatchObject({ protocol: DRIVER_PROTOCOL, browser_version: "Headless/9.9" })
    expect(reply.loads).toHaveLength(1)
  })

  test("are given the time-limit reply, with no context, once the run's time is up", async () => {
    const clock = fakeClock()
    const fakes = fakeLibrary({ scripts: { "http://localhost/slow": { during: () => clock.advance(1_001) } } })
    const loads = [
      driverLoad({ id: "slow", url: "http://localhost/slow" }),
      driverLoad({ id: "next", steps: [{ kind: "screenshot", name: "next" }] }),
      driverLoad({ id: "last" }),
    ]
    const reply = await runDriver(driverRequest({ deadline_ms: 1_000, loads }), fakeDeps(fakes, clock.now))
    expect(reply.loads.map((load) => load.outcome)).toEqual(["time_limit", "time_limit", "time_limit"])
    expect(fakes.browser.contexts).toHaveLength(1)
    expect(reply.loads[1]).toEqual({
      id: "next",
      outcome: "time_limit",
      detail: "The run's time was up.",
      status: null,
      final_url: null,
      redirects: [],
      redirected_to: null,
      went_on_statuses: [],
      ready: { selector: null, quiet: false, warmed: false },
      console: [],
      page_errors: [],
      http_failures: [],
      failed_requests: [],
      blocked: [],
      dismissed: { dialogs: 0, downloads: 0, popups: 0 },
      steps: [],
      cut: {},
    })
  })
})

describe("the sources of a request", () => {
  const steps = [{ kind: "evaluate" as const, script: "(arg, load) => load()", source: "rules" }]

  test("reach the steps that name them", async () => {
    const fakes = fakeLibrary()
    const request = driverRequest({ sources: { rules: "window.rules = 1" }, loads: [driverLoad({ steps })] })
    const reply = await runDriver(request, fakeDeps(fakes))
    expect(reply.loads[0]!.steps).toEqual([{ ok: true, kind: "evaluate", value: null }])
    expect(fakes.browser.contexts[0]!.pages[0]!.evaluated[0]).toContain("window.rules = 1")
  })

  test("are none when the request has none, and a step that names one fails as a step", async () => {
    const reply = await runDriver(driverRequest({ loads: [driverLoad({ steps })] }), fakeDeps(fakeLibrary()))
    expect(reply.loads[0]!.steps).toEqual([
      { ok: false, kind: "evaluate", error: "The request holds no source named rules." },
    ])
  })
})

describe("the end of a run", () => {
  test("closes the browser and then the proxy", async () => {
    const fakes = fakeLibrary()
    await runDriver(driverRequest(), fakeDeps(fakes))
    expect(fakes.browser.closed).toBe(true)
    expect(fakes.proxy.closed).toBe(true)
    expect(fakes.log.slice(-2)).toEqual(["browser closed", "proxy closed"])
  })

  test("closes both when a load throws unexpectedly", async () => {
    const fakes = fakeLibrary()
    fakes.browser.newContext = async () => {
      throw new Error("the library broke")
    }
    await expect(runDriver(driverRequest(), fakeDeps(fakes))).rejects.toThrow("the library broke")
    expect(fakes.browser.closed).toBe(true)
    expect(fakes.proxy.closed).toBe(true)
  })

  test("closes the proxy when the browser does not start", async () => {
    const fakes = fakeLibrary({ launchError: new Error("no browser") })
    await expect(runDriver(driverRequest(), fakeDeps(fakes))).rejects.toThrow("no browser")
    expect(fakes.proxy.closed).toBe(true)
    expect(fakes.browser.closed).toBe(false)
  })

  test("closes the proxy when the library cannot be loaded", async () => {
    const fakes = fakeLibrary()
    const deps = {
      ...fakeDeps(fakes),
      loadLibrary: () => {
        throw new Error("no library")
      },
    }
    await expect(runDriver(driverRequest(), deps)).rejects.toThrow("no library")
    expect(fakes.proxy.closed).toBe(true)
  })

  test("does not let a browser that fails to close hide the reply", async () => {
    const fakes = fakeLibrary()
    fakes.browser.close = async () => {
      throw new Error("already gone")
    }
    const reply = await runDriver(driverRequest(), fakeDeps(fakes))
    expect(reply.loads).toHaveLength(1)
    expect(fakes.proxy.closed).toBe(true)
  })
})

describe("a request it refuses", () => {
  test.each([
    ["engine_dir", { engine_dir: "engine" }],
    ["scratch_dir", { scratch_dir: "./scratch" }],
  ])("with a relative %s, before it starts anything", async (field, override) => {
    const fakes = fakeLibrary()
    let started = false
    const deps = {
      ...fakeDeps(fakes),
      startProxy: async () => {
        started = true
        return fakes.proxy
      },
    }
    await expect(runDriver(driverRequest(override), deps)).rejects.toThrow(`${field} must be an absolute path.`)
    expect(started).toBe(false)
  })

  test("with a host entry it cannot read, as a tool error", async () => {
    const fakes = fakeLibrary()
    const error = await runDriver(driverRequest({ hosts: ["https://example.test"] }), fakeDeps(fakes)).catch(
      (failure: unknown) => failure,
    )
    expect(isToolError(error) && error.code).toBe("invalid_argument")
    expect(fakes.launches).toHaveLength(0)
  })
})
