import { describe, expect, test } from "bun:test"
import { isLoopbackName, normalizeHost, parseHostRule, ruleHolds } from "./hosts"

const holds = (entries: string[], host: string) => ruleHolds(parseHostRule(entries), host)

describe("a name", () => {
  test("a pattern holds the names under its base at any depth, and not the base", () => {
    const entries = ["*.example.test"]
    expect(holds(entries, "app.example.test")).toBe(true)
    expect(holds(entries, "a.b.c.example.test")).toBe(true)
    expect(holds(entries, "example.test")).toBe(false)
    expect(holds(entries, "badexample.test")).toBe(false)
    expect(holds(entries, "example.test.evil.test")).toBe(false)
  })

  test("a name holds only itself", () => {
    expect(holds(["example.test"], "example.test")).toBe(true)
    expect(holds(["example.test"], "app.example.test")).toBe(false)
  })

  test("names compare without case and without a trailing dot", () => {
    expect(holds(["Example.TEST"], "EXAMPLE.test.")).toBe(true)
    expect(holds(["*.example.test."], "App.Example.Test")).toBe(true)
    expect(holds(["bücher.test"], "xn--bcher-kva.test")).toBe(true)
    expect(holds(["xn--bcher-kva.test"], "BÜCHER.test")).toBe(true)
  })

  test("a name is never held by an address entry, even when it looks like one", () => {
    expect(holds(["127.0.0.1"], "localhost")).toBe(false)
    expect(holds(["127.0.0.0/8"], "localhost")).toBe(false)
    expect(holds(["127.0.0.0/8"], "127.0.0.1.example.test")).toBe(false)
    expect(holds(["::1"], "localhost")).toBe(false)
  })

  test("an address is never held by a name entry", () => {
    expect(holds(["localhost", "*.localhost"], "127.0.0.1")).toBe(false)
    expect(holds(["example.test"], "[::1]")).toBe(false)
  })
})

describe("an address", () => {
  test("alternative spellings match", () => {
    for (const host of ["127.1", "2130706433", "0x7f.0.0.1", "127.0.0.1.", "[::ffff:127.0.0.1]", "::ffff:7f00:1"]) {
      expect(holds(["127.0.0.0/8"], host)).toBe(true)
    }
    expect(holds(["::1"], "[0:0:0:0:0:0:0:1]")).toBe(true)
    expect(holds(["[0:0:0:0:0:0:0:1]"], "::1")).toBe(true)
    expect(holds(["127.0.0.1"], "0177.0.0.1")).toBe(true)
  })

  test("an IPv4 range boundary", () => {
    const entries = ["10.0.0.0/8"]
    expect(holds(entries, "10.0.0.0")).toBe(true)
    expect(holds(entries, "10.255.255.255")).toBe(true)
    expect(holds(entries, "11.0.0.0")).toBe(false)
    expect(holds(entries, "9.255.255.255")).toBe(false)
  })

  test("a prefix of 0 holds every IPv4 address and a prefix of 32 holds one", () => {
    expect(holds(["0.0.0.0/0"], "203.0.113.9")).toBe(true)
    expect(holds(["1.2.3.4/32"], "1.2.3.4")).toBe(true)
    expect(holds(["1.2.3.4/32"], "1.2.3.5")).toBe(false)
  })

  test("an IPv6 range boundary", () => {
    expect(holds(["fd00::/8"], "fdff::1")).toBe(true)
    expect(holds(["fd00::/8"], "fe00::1")).toBe(false)
    expect(holds(["fd00::/8"], "fc00::1")).toBe(false)
    expect(holds(["2001:db8::/32"], "2001:db8:ffff::1")).toBe(true)
    expect(holds(["2001:db8::/32"], "2001:db9::1")).toBe(false)
  })

  test("a prefix of 0 holds every IPv6 address and a prefix of 128 holds one", () => {
    expect(holds(["::/0"], "2001:db8::1")).toBe(true)
    expect(holds(["2001:db8::1/128"], "2001:db8::1")).toBe(true)
    expect(holds(["2001:db8::1/128"], "2001:db8::2")).toBe(false)
  })

  test("a base that is not a network address is masked", () => {
    expect(holds(["192.168.1.5/16"], "192.168.200.1")).toBe(true)
    expect(holds(["192.168.1.5/16"], "192.169.0.1")).toBe(false)
    expect(holds(["fd12:3456::1/16"], "fd12::9")).toBe(true)
  })

  test("an IPv4 range holds no IPv6 address but a mapped one, and the reverse", () => {
    expect(holds(["0.0.0.0/0"], "::1")).toBe(false)
    expect(holds(["0.0.0.0/0"], "[::ffff:1.2.3.4]")).toBe(true)
    expect(holds(["::/0"], "127.0.0.1")).toBe(false)
    expect(holds(["::/0"], "[::ffff:1.2.3.4]")).toBe(false)
  })

  test("an entry written as a mapped address is an IPv4 entry", () => {
    expect(holds(["::ffff:10.0.0.0/104"], "10.9.9.9")).toBe(true)
    expect(holds(["::ffff:10.0.0.0/104"], "11.0.0.1")).toBe(false)
    expect(holds(["::ffff:10.0.0.1"], "10.0.0.1")).toBe(true)
  })
})

describe("a host that is none", () => {
  test("is not held and never throws", () => {
    for (const host of [
      "",
      "a b",
      "http://x",
      "x:80",
      "x:",
      "a/b",
      "u@x",
      "*.example.test",
      "a%20b",
      "[x]",
      "999.1.1.1",
      "1.2.3.4.5",
    ]) {
      expect(holds(["example.test", "*.example.test", "0.0.0.0/0", "::/0"], host)).toBe(false)
    }
  })
})

describe("normalizeHost", () => {
  test("gives the form a URL gives", () => {
    expect(normalizeHost("EXAMPLE.test.")).toBe("example.test")
    expect(normalizeHost("2130706433")).toBe("127.0.0.1")
    expect(normalizeHost("::1")).toBe("[::1]")
    expect(normalizeHost("[0:0:0:0:0:0:0:1]")).toBe("[::1]")
    expect(normalizeHost("[::ffff:127.0.0.1]")).toBe("127.0.0.1")
    expect(normalizeHost("bücher.test")).toBe("xn--bcher-kva.test")
  })
})

describe("isLoopbackName", () => {
  test("is true for localhost and the names under it", () => {
    for (const host of ["localhost", "LOCALHOST.", "a.localhost"]) {
      expect(isLoopbackName(host)).toBe(true)
    }
  })

  test("is false for anything else", () => {
    for (const host of ["localhost.example.test", "127.0.0.1", "[::1]", "notlocalhost", "", "a b"]) {
      expect(isLoopbackName(host)).toBe(false)
    }
  })
})
