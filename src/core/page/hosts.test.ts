import { describe, expect, test } from "bun:test"
import { isToolError } from "../errors"
import type { ToolOptions } from "../tool"
import { DEFAULT_PAGE_HOSTS, MAX_PAGE_HOSTS, hostRuleOf, parseHostRule, ruleHolds } from "./hosts"

function refusal(entries: readonly string[]) {
  try {
    parseHostRule(entries)
  } catch (error) {
    if (isToolError(error)) return error
    throw error
  }
  throw new Error(`${JSON.stringify(entries)} was read`)
}

describe("the default rule", () => {
  const rule = parseHostRule(DEFAULT_PAGE_HOSTS)

  test("holds the local machine", () => {
    for (const host of [
      "localhost",
      "app.localhost",
      "a.b.localhost",
      "127.0.0.1",
      "127.255.255.254",
      "[::1]",
      "::1",
    ]) {
      expect(ruleHolds(rule, host)).toBe(true)
    }
  })

  test("holds nothing else", () => {
    for (const host of [
      "example.test",
      "localhost.example.test",
      "notlocalhost",
      "10.0.0.1",
      "192.168.1.1",
      "[::2]",
      "0.0.0.0",
    ]) {
      expect(ruleHolds(rule, host)).toBe(false)
    }
  })
})

describe("parseHostRule", () => {
  test.each([
    "staging.example.test",
    "a_b.example.test",
    "*.example.test",
    "192.168.1.10",
    "::1",
    "[::1]",
    "2001:db8::1",
    "::ffff:127.0.0.1",
    "192.168.0.0/16",
    "192.168.1.5/16",
    "fd00::/8",
    "[fd00::]/8",
    "0.0.0.0/0",
    "::/0",
    "::ffff:10.0.0.0/104",
    "EXAMPLE.test",
    "example.test.",
    "bücher.test",
    "*.bücher.test",
    "  example.test  ",
  ])("reads %j", (entry) => {
    expect(parseHostRule([entry]).parsed).toHaveLength(1)
  })

  test("stores an international name in its ASCII form", () => {
    expect(parseHostRule(["bücher.test"]).parsed).toEqual([{ kind: "name", name: "xn--bcher-kva.test" }])
    expect(parseHostRule(["*.Example.TEST."]).parsed).toEqual([{ kind: "pattern", base: "example.test" }])
  })

  test("reads a range as the network its prefix gives", () => {
    expect(parseHostRule(["192.168.1.5/16"]).parsed).toEqual([{ kind: "v4", network: 0xc0a80000, prefix: 16 }])
    expect(parseHostRule(["fd12::1/8"]).parsed).toEqual([{ kind: "v6", network: 0xfdn << 120n, prefix: 8 }])
  })

  test("reads an IPv4 address mapped into IPv6 as an IPv4 entry", () => {
    expect(parseHostRule(["::ffff:10.1.2.3/112"]).parsed).toEqual([{ kind: "v4", network: 0x0a010000, prefix: 16 }])
    expect(parseHostRule(["[::ffff:10.1.2.3]"]).parsed).toEqual([{ kind: "v4", network: 0x0a010203, prefix: 32 }])
  })

  test.each([
    "",
    "   ",
    "*",
    "*.",
    "*.*.example.test",
    "a.*.b",
    "*example.test",
    "*.127.0.0.1",
    "*.[::1]",
    "http://localhost",
    "localhost:3000",
    "localhost:80",
    "[::1]:3000",
    "localhost/x",
    "localhost/",
    "user@host",
    "host?x=1",
    "host#x",
    "a b.example.test",
    "1.2.3.4/33",
    "::1/129",
    "1.2.3.4/x",
    "1.2.3.4/-1",
    "1.2.3.4/",
    "1.2.3.4/8/8",
    "example.test/8",
    "::ffff:10.0.0.0/95",
    "999.1.1.1",
    "1.2.3",
    "1.2.3.4.5",
    "127.1",
    "2130706433",
    "0x7f.0.0.1",
    "010.0.0.1",
    "[1.2.3.4]",
    "fe80::1%eth0",
    "a..b",
    ".",
    "a%41.test",
  ])("refuses %j", (entry) => {
    const error = refusal([entry])
    expect(error.code).toBe("invalid_argument")
    expect(error.details).toEqual({ setting: "page_hosts", entry: entry.trim() })
    expect(error.message).toContain("page_hosts")
  })

  test("quotes a long entry cut to 80 characters", () => {
    const error = refusal(["x".repeat(100) + "/"])
    expect(error.details?.entry).toBe(`${"x".repeat(79)}…`)
    expect(error.message).toContain(`"${"x".repeat(79)}…"`)
  })

  test("refuses more than the limit and reads the limit itself", () => {
    const names = (count: number) => Array.from({ length: count }, (_, index) => `h${index}.example.test`)
    const error = refusal(names(MAX_PAGE_HOSTS + 1))
    expect(error.code).toBe("invalid_argument")
    expect(error.details).toEqual({ setting: "page_hosts", max: MAX_PAGE_HOSTS })
    expect(parseHostRule(names(MAX_PAGE_HOSTS)).parsed).toHaveLength(MAX_PAGE_HOSTS)
  })

  test("keeps the trimmed entries in order", () => {
    expect(parseHostRule([" b.test", "*.a.test ", "10.0.0.0/8"]).entries).toEqual(["b.test", "*.a.test", "10.0.0.0/8"])
  })
})

describe("hostRuleOf", () => {
  test("gives the default when the setting names nothing", () => {
    const unset: (ToolOptions | undefined)[] = [undefined, {}, { page_hosts: [] }]
    for (const options of unset) {
      expect(hostRuleOf(options).entries).toEqual(DEFAULT_PAGE_HOSTS)
    }
  })

  test("reads a list, which replaces the default", () => {
    const rule = hostRuleOf({ page_hosts: ["staging.example.test"] })
    expect(rule.entries).toEqual(["staging.example.test"])
    expect(ruleHolds(rule, "staging.example.test")).toBe(true)
    expect(ruleHolds(rule, "localhost")).toBe(false)
  })

  test("refuses a list with an entry it cannot read", () => {
    expect(() => hostRuleOf({ page_hosts: ["localhost:3000"] })).toThrow(/page_hosts/)
  })
})
