import { normalizeHost } from "./hosts"

/** The port a browser connects to for a scheme whose URL names none; the schemes of a request that can leave the machine. */
const DEFAULT_PORTS: ReadonlyMap<string, number> = new Map([
  ["http:", 80],
  ["ws:", 80],
  ["https:", 443],
  ["wss:", 443],
])

/** The host in the form the proxy reports it, and the port the browser asks for. */
export type Endpoint = { host: string; port: number }

/** The host and port a URL goes to, or `undefined` when it is no URL or its scheme sends nothing to a host. */
export function endpointOf(url: string): Endpoint | undefined {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  const defaultPort = DEFAULT_PORTS.get(parsed.protocol)
  if (defaultPort === undefined) return undefined
  return {
    host: normalizeHost(parsed.hostname) ?? parsed.hostname,
    port: parsed.port === "" ? defaultPort : Number(parsed.port),
  }
}
