import { isIPv6 } from "node:net"
import { cut } from "../describe"
import { ToolError } from "../errors"
import type { ToolOptions } from "../tool"

/** The name of the setting that lists the hosts a call may load. */
export const PAGE_HOSTS_OPTION = "page_hosts"
/** How many entries the setting holds at most. */
export const MAX_PAGE_HOSTS = 50
/** The entries when the setting names none: the local machine. */
export const DEFAULT_PAGE_HOSTS: readonly string[] = ["localhost", "*.localhost", "127.0.0.0/8", "::1"]

/** The code point budget of an entry quoted in a message, including an ellipsis when cut. */
const MAX_ENTRY_LENGTH = 80
/** What a host never holds, whatever the URL parser would make of it: a path, a query, a user name, an escape or a space. */
const NOT_A_HOST = /[\s/?#@\\%]/
/** A host name once normalized: labels of ASCII letters, digits, `-` and `_` between single dots. */
const NAME = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/
/** A last label that a URL parser reads as a number, which makes the whole host an address or no host. */
const NUMERIC_LABEL = /^(?:\d+|0x.*)$/
/** One octet of a dotted-quad address, without a leading zero. */
const OCTET = /^(?:0|[1-9]\d{0,2})$/
const PREFIX = /^\d+$/
const IPV4_BITS = 32
const IPV6_BITS = 128
/** The leading 96 bits an IPv4 address mapped into IPv6 shares with every other: `::ffff:0:0/96`. */
const MAPPED_BITS = IPV6_BITS - IPV4_BITS
const MAPPED_MARKER = 0xffffn
const IPV4_MASK = 0xffffffff
const IPV6_MASK = (1n << BigInt(IPV6_BITS)) - 1n

/** One entry of the setting, read. An address is a range that holds one address. */
export type HostEntry =
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "pattern"; readonly base: string }
  | { readonly kind: "v4"; readonly network: number; readonly prefix: number }
  | { readonly kind: "v6"; readonly network: bigint; readonly prefix: number }

/** The hosts a call may load, read from the setting's entries. */
export type HostRule = {
  /** The entries as they were given, trimmed, in order: what another process is handed to read the same rule. */
  readonly entries: readonly string[]
  /** The entries as they were read, in the same order. */
  readonly parsed: readonly HostEntry[]
}

/** An IPv4 address in dotted-quad form as an unsigned number, else `undefined`; a leading zero is no quad. */
function parseV4(text: string): number | undefined {
  const parts = text.split(".")
  if (parts.length !== 4) return undefined
  let value = 0
  for (const part of parts) {
    if (!OCTET.test(part) || Number(part) > 255) return undefined
    value = value * 256 + Number(part)
  }
  return value
}

/** An IPv6 address without brackets or zone as a number, else `undefined`; `::` and a trailing dotted quad are read. */
function parseV6(text: string): bigint | undefined {
  if (text.includes("%") || !isIPv6(text)) return undefined
  const split = text.lastIndexOf(":") + 1
  let groups = text
  if (text.includes(".", split)) {
    const quad = parseV4(text.slice(split))
    if (quad === undefined) return undefined
    groups = `${text.slice(0, split)}${Math.floor(quad / 0x10000).toString(16)}:${(quad % 0x10000).toString(16)}`
  }
  const [left, right] = groups.split("::")
  const head = left === "" ? [] : left.split(":")
  const tail = right === undefined || right === "" ? [] : right.split(":")
  const gap = 8 - head.length - tail.length
  if (right === undefined ? gap !== 0 : gap < 1) return undefined
  return [...head, ...Array<string>(gap).fill("0"), ...tail].reduce(
    (value, group) => (value << 16n) | BigInt(`0x${group}`),
    0n,
  )
}

function formatV4(address: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(address / 2 ** shift) % 256).join(".")
}

/** Whether `address` is an IPv4 address mapped into IPv6, which a URL prints as `::ffff:xxxx:xxxx`. */
function isMapped(address: bigint): boolean {
  return address >> BigInt(IPV4_BITS) === MAPPED_MARKER
}

function mappedV4(address: bigint): number {
  return Number(address & BigInt(IPV4_MASK))
}

/**
 * The form a URL gives a host, or `undefined` when the text is no host: a name in lower case and ASCII, an IPv4
 * address as a dotted quad, or an IPv6 address in brackets. An IPv4 address mapped into IPv6 is that IPv4 address.
 */
export function normalizeHost(host: string): string | undefined {
  if (host === "" || NOT_A_HOST.test(host)) return undefined
  const bare = isIPv6(host)
  // A colon outside an address is a port, which a URL parser drops when it is the scheme's default.
  if (host.includes(":") && !bare && !(host.startsWith("[") && host.endsWith("]"))) return undefined
  let url: URL
  try {
    url = new URL(`http://${bare ? `[${host}]` : host}/`)
  } catch {
    return undefined
  }
  if (url.port !== "" || url.username !== "" || url.password !== "" || url.pathname !== "/") return undefined
  if (url.hostname.startsWith("[")) {
    const address = parseV6(url.hostname.slice(1, -1))
    if (address === undefined) return undefined
    return isMapped(address) ? formatV4(mappedV4(address)) : url.hostname
  }
  const name = url.hostname.endsWith(".") ? url.hostname.slice(0, -1) : url.hostname
  if (parseV4(name) !== undefined) return name
  // A runtime whose parser leaves a numeric host as written would let `0x7f.1` pass as a name.
  if (!NAME.test(name) || NUMERIC_LABEL.test(name.slice(name.lastIndexOf(".") + 1))) return undefined
  return name
}

function isAddress(host: string): boolean {
  return host.startsWith("[") || parseV4(host) !== undefined
}

/** A host name or a pattern's base once normalized; an address is none. */
function plainName(text: string): string | undefined {
  const host = normalizeHost(text)
  return host === undefined || isAddress(host) ? undefined : host
}

function rangeV4(address: number, prefix: number): HostEntry | undefined {
  if (prefix > IPV4_BITS) return undefined
  return { kind: "v4", network: (address & maskV4(prefix)) >>> 0, prefix }
}

function maskV4(prefix: number): number {
  return prefix === 0 ? 0 : (IPV4_MASK << (IPV4_BITS - prefix)) >>> 0
}

function maskV6(prefix: number): bigint {
  return IPV6_MASK ^ ((1n << BigInt(IPV6_BITS - prefix)) - 1n)
}

function rangeV6(address: bigint, prefix: number): HostEntry | undefined {
  if (prefix > IPV6_BITS) return undefined
  if (!isMapped(address)) return { kind: "v6", network: address & maskV6(prefix), prefix }
  return prefix < MAPPED_BITS ? undefined : rangeV4(mappedV4(address), prefix - MAPPED_BITS)
}

/** An address, or the range an address and a prefix give; a prefix left out holds the address alone. */
function addressEntry(text: string, prefix?: number): HostEntry | undefined {
  const v4 = parseV4(text)
  if (v4 !== undefined) return rangeV4(v4, prefix ?? IPV4_BITS)
  const v6 = parseV6(text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text)
  return v6 === undefined ? undefined : rangeV6(v6, prefix ?? IPV6_BITS)
}

function nameEntry(text: string): HostEntry | undefined {
  if (text.startsWith("*.")) {
    const base = plainName(text.slice(2))
    return base === undefined ? undefined : { kind: "pattern", base }
  }
  const name = plainName(text)
  return name === undefined ? undefined : { kind: "name", name }
}

function parseEntry(entry: string): HostEntry | undefined {
  const [address, prefix, ...rest] = entry.split("/")
  if (rest.length > 0) return undefined
  if (prefix !== undefined) return PREFIX.test(prefix) ? addressEntry(address, Number(prefix)) : undefined
  return addressEntry(address) ?? nameEntry(address)
}

/** Reads the entries; throws a ToolError `invalid_argument` for one it cannot read, or for more than MAX_PAGE_HOSTS. */
export function parseHostRule(entries: readonly string[]): HostRule {
  if (entries.length > MAX_PAGE_HOSTS) {
    throw new ToolError(
      "invalid_argument",
      `The ${PAGE_HOSTS_OPTION} setting holds ${entries.length} entries; at most ${MAX_PAGE_HOSTS} are allowed. Remove some, or use a *. pattern or an address range.`,
      { details: { setting: PAGE_HOSTS_OPTION, max: MAX_PAGE_HOSTS } },
    )
  }
  const trimmed = entries.map((entry) => entry.trim())
  const parsed = trimmed.map((entry) => {
    const read = parseEntry(entry)
    if (read !== undefined) return read
    const shown = cut(entry, MAX_ENTRY_LENGTH)
    throw new ToolError(
      "invalid_argument",
      `The ${PAGE_HOSTS_OPTION} setting has an entry that is not a host name, a *. pattern, an address or an address range: "${shown}". Write it without a scheme, a port or a path.`,
      { details: { setting: PAGE_HOSTS_OPTION, entry: shown } },
    )
  })
  return { entries: trimmed, parsed }
}

/** The rule of a call: the `page_hosts` option when it is a non-empty list of strings, else DEFAULT_PAGE_HOSTS. */
export function hostRuleOf(options: ToolOptions | undefined): HostRule {
  const value = options?.[PAGE_HOSTS_OPTION]
  return parseHostRule(Array.isArray(value) && value.length > 0 ? value : DEFAULT_PAGE_HOSTS)
}

function holdsV4(entry: HostEntry, address: number): boolean {
  return entry.kind === "v4" && (address & maskV4(entry.prefix)) >>> 0 === entry.network
}

function holdsV6(entry: HostEntry, address: bigint): boolean {
  return entry.kind === "v6" && (address & maskV6(entry.prefix)) === entry.network
}

function holdsName(entry: HostEntry, name: string): boolean {
  return (entry.kind === "name" && entry.name === name) || (entry.kind === "pattern" && name.endsWith(`.${entry.base}`))
}

/** Whether the rule holds the host, written in any form a URL accepts. */
export function ruleHolds(rule: HostRule, host: string): boolean {
  const normal = normalizeHost(host)
  if (normal === undefined) return false
  const v4 = parseV4(normal)
  if (v4 !== undefined) return rule.parsed.some((entry) => holdsV4(entry, v4))
  if (normal.startsWith("[")) {
    const v6 = parseV6(normal.slice(1, -1))
    return v6 !== undefined && rule.parsed.some((entry) => holdsV6(entry, v6))
  }
  return rule.parsed.some((entry) => holdsName(entry, normal))
}

/** Whether the host is `localhost` or a name under it, which resolves to the loopback address without a query. */
export function isLoopbackName(host: string): boolean {
  const normal = normalizeHost(host)
  return normal !== undefined && (normal === "localhost" || normal.endsWith(".localhost"))
}
