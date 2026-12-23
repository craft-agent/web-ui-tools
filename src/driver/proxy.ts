import { lookup as dnsLookup } from "node:dns/promises"
import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
} from "node:http"
import { connect, isIP, type AddressInfo, type Socket } from "node:net"
import type { Duplex } from "node:stream"
import { isLoopbackName, normalizeHost, ruleHolds, type HostRule } from "../core/page/hosts"

/** What the proxy refused, summed by host and port. */
export type Refused = { host: string; port: number; count: number }

/** A running proxy that lets through only the hosts of a rule. */
export type FilterProxy = {
  /** The port on the loopback address the proxy listens on. */
  readonly port: number
  /** What was refused since the last call, summed by host and port in order of first refusal; the sums start again. */
  takeRefused(): Refused[]
  /** What `takeRefused` would give now, as copies; the sums go on. */
  refusedSoFar(): Refused[]
  /** Stops listening and destroys every connection that is open. */
  close(): Promise<void>
}

/** What a proxy takes besides its rule; a test supplies its own. */
export type ProxyOptions = {
  /** The addresses of a name the rule holds, in the order to try them; by default the system resolver's (`dns.lookup` with `all`). */
  lookup?: (host: string) => Promise<string[]>
  /** How long a connection to a host may take, in milliseconds; 10_000 by default. */
  connectTimeoutMs?: number
}

/** The only address the proxy listens on: the browser is the one client, on this machine. */
const LISTEN_ADDRESS = "127.0.0.1"
/** The addresses `localhost` and the names under it stand for, in the order to try them, which no resolver is asked for. */
const LOOPBACK_ADDRESSES: readonly string[] = ["127.0.0.1", "::1"]
/** How long a connection to a host may take when the options say nothing. */
const DEFAULT_CONNECT_TIMEOUT_MS = 10_000
/** The port of a plain request whose URL names none. */
const DEFAULT_HTTP_PORT = 80
/** How many distinct hosts and ports are kept apart as refused; the refusals past them are summed in one entry. */
const MAX_REFUSED_KEYS = 1_000
/** How many characters of a refused host are kept: a host name is at most 255. */
const MAX_REFUSED_HOST = 255
/** The entry that sums the refusals past MAX_REFUSED_KEYS. */
const MORE_REFUSED: Pick<Refused, "host" | "port"> = { host: "(more)", port: 0 }
/** A tunnel's target: a host, or an IPv6 address in brackets, then the port after a colon. */
const AUTHORITY = /^(?:\[([^\]]+)\]|([^\s:[\]]+)):(\d{1,5})$/
const MAX_PORT = 65_535
/** The headers that belong to one connection, not to the request or the response, and so are not passed on. */
const HOP_BY_HOP = new Set([
  "proxy-connection",
  "proxy-authorization",
  "proxy-authenticate",
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "upgrade",
])

const BAD_REQUEST = "HTTP/1.1 400 Bad Request\r\n\r\n"
const FORBIDDEN = "HTTP/1.1 403 Forbidden\r\n\r\n"
const BAD_GATEWAY = "HTTP/1.1 502 Bad Gateway\r\n\r\n"
const ESTABLISHED = "HTTP/1.1 200 Connection Established\r\n\r\n"

/** The system resolver's addresses of a name, in the order it gives them. */
async function systemLookup(host: string): Promise<string[]> {
  return (await dnsLookup(host, { all: true })).map((record) => record.address)
}

/** The addresses to try for a host the rule holds; a name outside the rule never gets here. */
async function addressesOf(host: string, lookup: (host: string) => Promise<string[]>): Promise<string[]> {
  const normal = normalizeHost(host)
  if (normal === undefined) return []
  if (normal.startsWith("[")) return [normal.slice(1, -1)]
  if (isIP(normal) === 4) return [normal]
  if (isLoopbackName(normal)) return [...LOOPBACK_ADDRESSES]
  // A resolver that answers with a name would make `net.connect` resolve it again, outside the rule.
  return (await lookup(normal)).filter((address) => isIP(address) !== 0)
}

/** One connection to an address: the socket once it connects, `undefined` on an error, a timeout or a close. */
function connectOnce(
  address: string,
  port: number,
  timeoutMs: number,
  track: (socket: Socket) => void,
): Promise<Socket | undefined> {
  return new Promise((resolve) => {
    const socket = connect({ host: address, port })
    track(socket)
    const settle = (connected: boolean) => {
      clearTimeout(timer)
      socket.off("connect", onConnect)
      socket.off("error", onFail)
      socket.off("close", onFail)
      if (!connected) socket.destroy()
      resolve(connected ? socket : undefined)
    }
    const onConnect = () => settle(true)
    const onFail = () => settle(false)
    const timer = setTimeout(onFail, timeoutMs)
    socket.once("connect", onConnect)
    socket.once("error", onFail)
    socket.once("close", onFail)
  })
}

/** The headers a request or a response passes on: all but the hop-by-hop ones and those the `connection` header names. */
function passedHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const named = new Set(
    (headers.connection ?? "")
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name !== ""),
  )
  const passed: OutgoingHttpHeaders = {}
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && !HOP_BY_HOP.has(name) && !named.has(name)) passed[name] = value
  }
  return passed
}

/** The host and port a `CONNECT` asks for, or `undefined` when the target is no `host:port` with a port from 1 to 65535. */
function parseAuthority(target: string): { host: string; port: number } | undefined {
  const match = AUTHORITY.exec(target)
  if (match === null) return undefined
  const port = Number(match[3])
  if (port < 1 || port > MAX_PORT) return undefined
  if (match[1] !== undefined) return isIP(match[1]) === 6 ? { host: `[${match[1]}]`, port } : undefined
  return { host: match[2], port }
}

/** Starts an HTTP proxy on 127.0.0.1 that lets through only the hosts the rule holds. */
export function startFilterProxy(rule: HostRule, options: ProxyOptions = {}): Promise<FilterProxy> {
  const lookup = options.lookup ?? systemLookup
  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
  const open = new Set<Socket>()
  const refused = new Map<string, Refused>()
  /** The refusals of hosts that came after the map was full. */
  let beyondBound = 0
  let closing: Promise<void> | undefined

  /** Keeps the socket to be destroyed at close; an error on it is no one's to throw. */
  function track(socket: Socket): void {
    socket.on("error", () => {})
    if (closing !== undefined) {
      socket.destroy()
      return
    }
    open.add(socket)
    socket.once("close", () => open.delete(socket))
  }

  function refuse(host: string, port: number): void {
    const shown = Array.from((normalizeHost(host) ?? host).toLowerCase())
      .slice(0, MAX_REFUSED_HOST)
      .join("")
    const key = `${port} ${shown}`
    const entry = refused.get(key)
    if (entry !== undefined) entry.count += 1
    else if (refused.size < MAX_REFUSED_KEYS) refused.set(key, { host: shown, port, count: 1 })
    else beyondBound += 1
  }

  /** The refusals summed since the sums last started, as copies. */
  function refusedSums(): Refused[] {
    const sums = [...refused.values()].map((entry) => ({ ...entry }))
    if (beyondBound > 0) sums.push({ ...MORE_REFUSED, count: beyondBound })
    return sums
  }

  /** A socket to the host, or `undefined` when no address of it connects. */
  async function connectTo(host: string, port: number): Promise<Socket | undefined> {
    let addresses: string[]
    try {
      addresses = await addressesOf(host, lookup)
    } catch {
      return undefined
    }
    for (const address of addresses) {
      const socket = await connectOnce(address, port, connectTimeoutMs, track)
      if (socket !== undefined) return socket
    }
    return undefined
  }

  /** Passes a plain request on to a host the rule holds, and the answer back. */
  async function relay(req: IncomingMessage, res: ServerResponse, target: URL): Promise<void> {
    const client = req.socket
    const port = target.port === "" ? DEFAULT_HTTP_PORT : Number(target.port)
    if (!ruleHolds(rule, target.hostname)) {
      refuse(target.hostname, port)
      client.destroy()
      return
    }
    const upstream = await connectTo(target.hostname, port)
    if (upstream === undefined || client.destroyed) {
      upstream?.destroy()
      client.destroy()
      return
    }
    const fail = () => {
      client.destroy()
      upstream.destroy()
    }
    try {
      const out = httpRequest({
        method: req.method,
        host: target.hostname,
        port,
        path: `${target.pathname}${target.search}`,
        headers: passedHeaders(req.headers),
        // No agent: with `agent: false` Node ignores `createConnection` and resolves and connects by itself.
        createConnection: () => upstream,
      })
      out.on("error", fail)
      out.on("response", (answer) => {
        try {
          res.writeHead(answer.statusCode ?? 502, answer.statusMessage, passedHeaders(answer.headers))
        } catch {
          fail()
          return
        }
        answer.on("error", fail)
        answer.once("close", () => {
          if (!answer.complete) fail()
        })
        answer.pipe(res)
      })
      req.on("error", fail)
      res.once("close", () => upstream.destroy())
      req.pipe(out)
    } catch {
      fail()
    }
  }

  /** Opens a tunnel to a host the rule holds, or answers why not. */
  async function tunnel(req: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    const target = parseAuthority(req.url ?? "")
    if (target === undefined) {
      client.end(BAD_REQUEST)
      return
    }
    if (!ruleHolds(rule, target.host)) {
      refuse(target.host, target.port)
      client.end(FORBIDDEN)
      return
    }
    const upstream = await connectTo(target.host, target.port)
    if (upstream === undefined) {
      client.end(BAD_GATEWAY)
      return
    }
    if (client.destroyed) {
      upstream.destroy()
      return
    }
    client.write(ESTABLISHED)
    if (head.length > 0) upstream.write(head)
    client.pipe(upstream)
    upstream.pipe(client)
    client.once("close", () => upstream.destroy())
    client.once("error", () => upstream.destroy())
    upstream.once("close", () => client.destroy())
  }

  const server = createServer((req, res) => {
    let target: URL | undefined
    try {
      target = new URL(req.url ?? "")
    } catch {
      target = undefined
    }
    if (target?.protocol !== "http:") {
      req.socket.destroy()
      return
    }
    relay(req, res, target).catch(() => req.socket.destroy())
  })
  server.on("connection", track)
  server.on("connect", (req, client, head) => {
    tunnel(req, client, head).catch(() => client.destroy())
  })
  server.on("upgrade", (_req, client) => client.destroy())
  server.on("clientError", (_error, client) => client.destroy())
  server.on("error", () => {})

  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, LISTEN_ADDRESS, () => {
      server.off("error", reject)
      resolve({
        port: (server.address() as AddressInfo).port,
        takeRefused() {
          const sums = refusedSums()
          refused.clear()
          beyondBound = 0
          return sums
        },
        refusedSoFar: refusedSums,
        close() {
          closing ??= new Promise((done) => {
            server.close(() => done())
            for (const socket of open) socket.destroy()
          })
          return closing
        },
      })
    })
  })
}
