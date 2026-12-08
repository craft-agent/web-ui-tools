import { createServer as createHttpServer, type IncomingHttpHeaders } from "node:http"
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net"
import { DEFAULT_PAGE_HOSTS, parseHostRule } from "../core/page/hosts"
import { startFilterProxy, type FilterProxy, type ProxyOptions } from "./proxy"

/** How long a test waits for the proxy before it gives up. */
const WAIT_MS = 3_000

/** What an origin server saw of one request. */
export type Seen = { method?: string; url?: string; headers: IncomingHttpHeaders; body: string }

/** A connection a test holds to the proxy, with everything it received. */
export type Client = {
  socket: Socket
  received(): string
  /** Resolves once what was received holds the text; rejects after WAIT_MS. */
  waitFor(text: string): Promise<void>
  /** Resolves once the proxy closed the connection; rejects after WAIT_MS. */
  closed(): Promise<void>
}

const cleanups: (() => Promise<void>)[] = []

/** Stops what the test started; call it after each test. */
export async function cleanUp(): Promise<void> {
  await Promise.all(cleanups.splice(0).map((stop) => stop()))
}

/** Listens on the address, at a port the system picks, and stops at `cleanUp`. */
export function listen<T extends Server>(server: T, host = "127.0.0.1"): Promise<{ server: T; port: number }> {
  const sockets = new Set<Socket>()
  server.on("connection", (socket: Socket) => {
    sockets.add(socket)
    socket.on("error", () => {})
    socket.once("close", () => sockets.delete(socket))
  })
  cleanups.push(
    () =>
      new Promise((done) => {
        server.close(() => done())
        for (const socket of sockets) socket.destroy()
      }),
  )
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, host, () => resolve({ server, port: (server.address() as AddressInfo).port }))
  })
}

/** A port on the loopback address that nothing listens on. */
export async function closedPort(): Promise<number> {
  const server = createServer()
  const { port } = await new Promise<{ port: number }>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as AddressInfo).port }))
  })
  await new Promise((done) => server.close(done))
  return port
}

/** An HTTP server that answers every request `201`, and the requests it saw. */
export async function startOrigin(): Promise<{ port: number; seen: Seen[] }> {
  const seen: Seen[] = []
  const server = createHttpServer((req, res) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() })
      res.writeHead(201, "Made", { "x-origin": "yes", "proxy-authenticate": "Basic", "content-type": "text/plain" })
      res.end(`${req.method} ${req.url}`)
    })
  })
  return { port: (await listen(server)).port, seen }
}

/** A TCP server that sends back every byte it receives, on the given address. */
export async function startEcho(host = "127.0.0.1"): Promise<number> {
  const server = createServer((socket) => {
    socket.on("error", () => {})
    socket.pipe(socket)
  })
  return (await listen(server, host)).port
}

/** A proxy on the default rule, or on the entries given; it stops at `cleanUp`. */
export async function startProxy(
  entries: readonly string[] = DEFAULT_PAGE_HOSTS,
  options?: ProxyOptions,
): Promise<FilterProxy> {
  const proxy = await startFilterProxy(parseHostRule(entries), options)
  cleanups.push(() => proxy.close())
  return proxy
}

/** Connects to the proxy and writes `first`. */
export function openClient(port: number, first: string | Buffer): Promise<Client> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: "127.0.0.1", port })
    let received = ""
    const watchers: (() => void)[] = []
    let closed = false
    socket.on("data", (chunk: Buffer) => {
      received += chunk.toString("latin1")
      for (const watch of watchers) watch()
    })
    socket.on("error", () => {})
    socket.once("close", () => {
      closed = true
      for (const watch of watchers) watch()
    })
    const until = (done: () => boolean, what: string) =>
      new Promise<void>((ok, fail) => {
        const timer = setTimeout(() => fail(new Error(`${what}; received ${JSON.stringify(received)}`)), WAIT_MS)
        const watch = () => {
          if (!done()) return
          clearTimeout(timer)
          ok()
        }
        watchers.push(watch)
        watch()
      })
    cleanups.push(async () => void socket.destroy())
    socket.once("error", reject)
    socket.once("connect", () => {
      socket.write(first)
      resolve({
        socket,
        received: () => received,
        waitFor: (text) => until(() => received.includes(text), `no ${JSON.stringify(text)}`),
        closed: () => until(() => closed, "not closed"),
      })
    })
  })
}

/** Writes the bytes to the proxy and returns everything it sends back until it closes the connection. */
export async function exchange(port: number, first: string | Buffer): Promise<string> {
  const client = await openClient(port, first)
  await client.closed()
  return client.received()
}
