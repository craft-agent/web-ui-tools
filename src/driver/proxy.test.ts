import { afterEach, describe, expect, test } from "bun:test"
import { request, type IncomingHttpHeaders } from "node:http"
import { cleanUp, closedPort, exchange, openClient, startEcho, startOrigin, startProxy } from "./proxy.testing"

afterEach(cleanUp)

type Answer = { status?: number; message?: string; headers: IncomingHttpHeaders; body: string }

/** A plain request the way the browser sends it to a proxy: the target in absolute form. */
function viaProxy(
  proxyPort: number,
  method: string,
  target: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: proxyPort, method, path: target, headers, agent: false }, (res) => {
      const chunks: Buffer[] = []
      res.on("data", (chunk: Buffer) => chunks.push(chunk))
      res.on("end", () =>
        resolve({
          status: res.statusCode,
          message: res.statusMessage,
          headers: res.headers,
          body: Buffer.concat(chunks).toString(),
        }),
      )
    })
    req.on("error", reject)
    req.end(body)
  })
}

/** A plain GET written by hand, which the proxy closes when it refuses it. */
function rawGet(port: number, target: string, extra = ""): Promise<string> {
  return exchange(port, `GET ${target} HTTP/1.1\r\nHost: x\r\n${extra}\r\n`)
}

describe("a plain request the rule holds", () => {
  test("reaches the server in origin form, and its answer comes back", async () => {
    const origin = await startOrigin()
    const proxy = await startProxy()
    const answer = await viaProxy(proxy.port, "GET", `http://localhost:${origin.port}/a/b?c=1&d=2`, {
      host: `localhost:${origin.port}`,
      "proxy-connection": "keep-alive",
      "proxy-authorization": "Basic eDp5",
      connection: "x-secret",
      "x-secret": "s",
      "x-kept": "k",
    })
    expect(answer).toMatchObject({ status: 201, message: "Made", body: "GET /a/b?c=1&d=2" })
    expect(answer.headers["x-origin"]).toBe("yes")
    expect(answer.headers["proxy-authenticate"]).toBeUndefined()
    const [seen] = origin.seen
    expect(seen.url).toBe("/a/b?c=1&d=2")
    expect(seen.headers.host).toBe(`localhost:${origin.port}`)
    expect(seen.headers["x-kept"]).toBe("k")
    for (const name of ["proxy-connection", "proxy-authorization", "x-secret"])
      expect(seen.headers[name]).toBeUndefined()
    expect(proxy.takeRefused()).toEqual([])
  })

  test("carries a body", async () => {
    const origin = await startOrigin()
    const proxy = await startProxy()
    const answer = await viaProxy(
      proxy.port,
      "POST",
      `http://127.0.0.1:${origin.port}/p`,
      { "content-length": "7" },
      "a=1&b=2",
    )
    expect(answer.status).toBe(201)
    expect(origin.seen[0]).toMatchObject({ method: "POST", url: "/p", body: "a=1&b=2" })
  })

  test("is held to the rule in the form a URL gives the host", async () => {
    const origin = await startOrigin()
    const names: string[] = []
    const proxy = await startProxy(["staging.example.test"], {
      lookup: async (host) => {
        names.push(host)
        return ["127.0.0.1"]
      },
    })
    const answer = await viaProxy(proxy.port, "GET", `http://STAGING.Example.test.:${origin.port}/`)
    expect(answer.status).toBe(201)
    expect(names).toEqual(["staging.example.test"])
  })

  test("closes the connection when no address of the host connects", async () => {
    const proxy = await startProxy()
    const client = await openClient(
      proxy.port,
      `GET http://localhost:${await closedPort()}/ HTTP/1.1\r\nHost: x\r\n\r\n`,
    )
    await client.closed()
    expect(client.received()).toBe("")
  })
})

describe("a plain request the rule does not hold", () => {
  test("is closed without an answer, never reaches a server and is counted", async () => {
    const origin = await startOrigin()
    const names: string[] = []
    const proxy = await startProxy(undefined, {
      lookup: async (host) => {
        names.push(host)
        return []
      },
    })
    for (const target of [
      "http://Outside.test/a",
      "http://outside.test/b",
      "http://outside.test:8080/",
      "http://10.0.0.1/",
    ]) {
      expect(await rawGet(proxy.port, target)).toBe("")
    }
    expect(await rawGet(proxy.port, `http://example.test:${origin.port}/`)).toBe("")
    expect(origin.seen).toEqual([])
    expect(names).toEqual([])
    expect(proxy.takeRefused()).toEqual([
      { host: "outside.test", port: 80, count: 2 },
      { host: "outside.test", port: 8080, count: 1 },
      { host: "10.0.0.1", port: 80, count: 1 },
      { host: "example.test", port: origin.port, count: 1 },
    ])
    expect(proxy.takeRefused()).toEqual([])
  })

  test("is counted again from nothing after takeRefused", async () => {
    const proxy = await startProxy()
    await rawGet(proxy.port, "http://outside.test/")
    expect(proxy.takeRefused()).toHaveLength(1)
    await rawGet(proxy.port, "http://outside.test/")
    expect(proxy.takeRefused()).toEqual([{ host: "outside.test", port: 80, count: 1 }])
  })

  test("is given so far as copies, which neither later refusals nor the taking change", async () => {
    const proxy = await startProxy()
    await rawGet(proxy.port, "http://outside.test/")
    const soFar = proxy.refusedSoFar()
    await rawGet(proxy.port, "http://outside.test/")
    expect(soFar).toEqual([{ host: "outside.test", port: 80, count: 1 }])
    expect(proxy.takeRefused()).toEqual([{ host: "outside.test", port: 80, count: 2 }])
    expect(proxy.refusedSoFar()).toEqual([])
  })

  test("keeps a bounded number of hosts and sums the rest", async () => {
    const proxy = await startProxy()
    const hosts = Array.from({ length: 1_040 }, (_, i) => `h${i}.test`)
    for (let at = 0; at < hosts.length; at += 80) {
      await Promise.all(hosts.slice(at, at + 80).map((host) => rawGet(proxy.port, `http://${host}/`)))
    }
    await rawGet(proxy.port, "http://h0.test/")
    const refused = proxy.takeRefused()
    expect(refused).toHaveLength(1_001)
    expect(refused.at(-1)).toEqual({ host: "(more)", port: 0, count: 40 })
    expect(refused.find((entry) => entry.host === "h0.test")?.count).toBe(2)
    expect(new Set(refused.map((entry) => entry.host)).size).toBe(1_001)
  })
})

describe("what is no page's request", () => {
  test.each(["/x", "https://localhost/", "ftp://localhost/", "ws://localhost/"])(
    "%s is closed and not counted",
    async (target) => {
      const proxy = await startProxy()
      expect(await rawGet(proxy.port, target)).toBe("")
      expect(proxy.takeRefused()).toEqual([])
    },
  )

  test("an upgrade is closed", async () => {
    const origin = await startOrigin()
    const proxy = await startProxy()
    const answer = await rawGet(
      proxy.port,
      `http://localhost:${origin.port}/`,
      "Connection: Upgrade\r\nUpgrade: websocket\r\n",
    )
    expect(answer).toBe("")
    expect(origin.seen).toEqual([])
  })

  test("garbage closes its connection and the proxy serves the next client", async () => {
    const origin = await startOrigin()
    const proxy = await startProxy()
    expect(await exchange(proxy.port, Buffer.from([0, 1, 2, 255, 254, 13, 10, 13, 10]))).not.toContain("201")
    expect(await exchange(proxy.port, "GET\r\n\r\n")).not.toContain("201")
    const answer = await viaProxy(proxy.port, "GET", `http://localhost:${origin.port}/after`)
    expect(answer.body).toBe("GET /after")
  })
})

describe("close", () => {
  test("ends an open tunnel and resolves, and again", async () => {
    const echo = await startEcho()
    const proxy = await startProxy()
    const client = await openClient(proxy.port, `CONNECT localhost:${echo} HTTP/1.1\r\nHost: x\r\n\r\n`)
    await client.waitFor("200 Connection Established")
    await proxy.close()
    await client.closed()
    await proxy.close()
  })
})
