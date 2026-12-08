import { afterEach, describe, expect, test } from "bun:test"
import { cleanUp, closedPort, exchange, openClient, startEcho, startProxy } from "./proxy.testing"

afterEach(cleanUp)

const ESTABLISHED = "HTTP/1.1 200 Connection Established\r\n\r\n"
const FORBIDDEN = "HTTP/1.1 403 Forbidden\r\n\r\n"

function connectTo(target: string, extra = ""): string {
  return `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n${extra}`
}

/** The port of an echo server on `::1`, or `undefined` on a machine that cannot bind it. */
async function listenIpv6(): Promise<number | undefined> {
  try {
    return await startEcho("::1")
  } catch {
    return undefined
  }
}

describe("CONNECT to a host the rule holds", () => {
  test("tunnels bytes both ways, including those sent with the request", async () => {
    const echo = await startEcho()
    const proxy = await startProxy()
    const client = await openClient(proxy.port, connectTo(`localhost:${echo}`, "early"))
    await client.waitFor(`${ESTABLISHED}early`)
    client.socket.write("later")
    await client.waitFor(`${ESTABLISHED}earlylater`)
    expect(proxy.takeRefused()).toEqual([])
  })

  test("answers 502 when nothing listens", async () => {
    const proxy = await startProxy()
    const answer = await exchange(proxy.port, connectTo(`localhost:${await closedPort()}`))
    expect(answer).toBe("HTTP/1.1 502 Bad Gateway\r\n\r\n")
    expect(proxy.takeRefused()).toEqual([])
  })

  test("tunnels to an IPv6 address in brackets", async () => {
    const echo = await listenIpv6()
    if (echo === undefined) return
    const proxy = await startProxy()
    const client = await openClient(proxy.port, connectTo(`[::1]:${echo}`, "v6"))
    await client.waitFor(`${ESTABLISHED}v6`)
  })
})

describe("CONNECT to a host the rule does not hold", () => {
  test("answers 403 and counts it", async () => {
    const names: string[] = []
    const proxy = await startProxy(undefined, {
      lookup: async (host) => {
        names.push(host)
        return ["127.0.0.1"]
      },
    })
    expect(await exchange(proxy.port, connectTo("outside.test:443"))).toBe(FORBIDDEN)
    expect(await exchange(proxy.port, connectTo("OUTSIDE.test:443"))).toBe(FORBIDDEN)
    expect(await exchange(proxy.port, connectTo("192.168.1.1:22"))).toBe(FORBIDDEN)
    expect(names).toEqual([])
    expect(proxy.takeRefused()).toEqual([
      { host: "outside.test", port: 443, count: 2 },
      { host: "192.168.1.1", port: 22, count: 1 },
    ])
  })

  test("refuses an IPv6 address outside the rule", async () => {
    const proxy = await startProxy(["127.0.0.0/8"])
    expect(await exchange(proxy.port, connectTo("[::1]:80"))).toBe(FORBIDDEN)
    expect(proxy.takeRefused()).toEqual([{ host: "[::1]", port: 80, count: 1 }])
  })

  test.each(["no-port", "host:0", "host:99999", "host:+80", "[::1", "[not-an-address]:80", ":80"])(
    "answers 400 to the malformed %s and counts nothing",
    async (target) => {
      const proxy = await startProxy()
      expect(await exchange(proxy.port, connectTo(target))).toBe("HTTP/1.1 400 Bad Request\r\n\r\n")
      expect(proxy.takeRefused()).toEqual([])
    },
  )
})

describe("which addresses a host is connected at", () => {
  test.each(["localhost", "app.localhost", "LOCALHOST."])("%s is not looked up", async (name) => {
    const echo = await startEcho()
    const names: string[] = []
    const proxy = await startProxy(undefined, {
      lookup: async (host) => {
        names.push(host)
        return []
      },
    })
    const client = await openClient(proxy.port, connectTo(`${name}:${echo}`, "x"))
    await client.waitFor(`${ESTABLISHED}x`)
    expect(names).toEqual([])
  })

  test("a refused first loopback address is followed by the next", async () => {
    const echo = await listenIpv6()
    if (echo === undefined) return
    const proxy = await startProxy()
    const client = await openClient(proxy.port, connectTo(`localhost:${echo}`, "v6"))
    await client.waitFor(`${ESTABLISHED}v6`)
  })

  test("a listed name is connected through the lookup, skipping what is no address or refuses", async () => {
    const echo = await startEcho()
    const names: string[] = []
    const proxy = await startProxy(["staging.example.test", "*.example.test"], {
      lookup: async (host) => {
        names.push(host)
        return ["not an address", "::1", "127.0.0.1"]
      },
    })
    const client = await openClient(proxy.port, connectTo(`staging.example.test:${echo}`, "ok"))
    await client.waitFor(`${ESTABLISHED}ok`)
    expect(names).toEqual(["staging.example.test"])
  })

  test("a name the rule lacks never reaches the lookup", async () => {
    const names: string[] = []
    const proxy = await startProxy(["staging.example.test"], {
      lookup: async (host) => {
        names.push(host)
        return ["127.0.0.1"]
      },
    })
    expect(await exchange(proxy.port, connectTo("example.test:80"))).toBe(FORBIDDEN)
    expect(await exchange(proxy.port, connectTo("a.staging.example.test:80"))).toBe(FORBIDDEN)
    expect(names).toEqual([])
  })

  test("a lookup that fails or answers nothing gives 502", async () => {
    const proxy = await startProxy(["staging.example.test"], {
      lookup: async () => {
        throw new Error("no such name")
      },
    })
    expect(await exchange(proxy.port, connectTo("staging.example.test:80"))).toBe("HTTP/1.1 502 Bad Gateway\r\n\r\n")
  })
})
