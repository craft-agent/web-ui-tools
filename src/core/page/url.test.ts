import { describe, expect, test } from "bun:test"
import { isToolError, type ToolError } from "../errors"
import { DEFAULT_PAGE_HOSTS, parseHostRule } from "./hosts"
import { checkPageUrl } from "./url"

const rule = parseHostRule(DEFAULT_PAGE_HOSTS)

function refusal(input: string): ToolError {
  try {
    checkPageUrl(input, rule)
  } catch (error) {
    if (isToolError(error)) return error
    throw error
  }
  throw new Error(`${input} was allowed`)
}

describe("checkPageUrl", () => {
  test.each(["http://localhost:3000/a?b#c", "https://app.localhost/", "http://127.0.0.1:8080", "http://[::1]:5173/"])(
    "returns the URL of %s",
    (input) => {
      const url = checkPageUrl(input, rule)
      expect(url).toBeInstanceOf(URL)
      expect(url.href).toBe(new URL(input).href)
    },
  )

  test("refuses text that is no URL", () => {
    for (const input of ["", "/just/a/path", "http://", "http://exa mple.test/"]) {
      const error = refusal(input)
      expect(error.code).toBe("invalid_argument")
      expect(error.message).toContain("is not a URL")
    }
  })

  test("quotes a long input cut to 200 characters", () => {
    expect(refusal("x".repeat(300)).message).toContain(`"${"x".repeat(199)}…"`)
  })

  test("refuses a scheme that is not http or https", () => {
    for (const [input, scheme] of [
      ["ftp://localhost/", "ftp"],
      ["javascript:alert(1)", "javascript"],
      ["data:text/html,x", "data"],
      ["file:///tmp/x.html", "file"],
    ]) {
      const error = refusal(input)
      expect(error.code).toBe("invalid_argument")
      expect(error.details).toEqual({ scheme })
      expect(error.message).toContain("http or https")
    }
  })

  test("says a file is served on the local machine first", () => {
    expect(refusal("file:///tmp/x.html").message).toContain("served on the local machine")
    expect(refusal("ftp://localhost/").message).not.toContain("served")
  })

  test("refuses a user name or a password without showing the URL", () => {
    for (const input of ["http://user:pw@localhost/", "http://user@localhost/", "https://:pw@localhost/"]) {
      const error = refusal(input)
      expect(error.code).toBe("invalid_argument")
      expect(error.message).toContain("no user name or password")
      expect(error.details).toBeUndefined()
      expect(error.message).not.toMatch(/user:|pw|localhost/)
    }
  })

  test("refuses a host outside the rule as forbidden, with the host in its normalized form", () => {
    for (const [input, host] of [
      ["http://example.test/", "example.test"],
      ["http://EXAMPLE.test./x", "example.test"],
      ["http://2130706433.example.test/", "2130706433.example.test"],
      ["http://localhost.example.test/", "localhost.example.test"],
      ["http://3232235777/", "192.168.1.1"],
      ["http://[fd00::1]/", "[fd00::1]"],
    ]) {
      const error = refusal(input)
      expect(error.code).toBe("forbidden")
      expect(error.details).toEqual({ reason: "host_not_allowed", host })
      expect(error.message).toContain("page_hosts")
    }
  })

  test("allows an address written as a number when it is inside the rule", () => {
    expect(checkPageUrl("http://2130706433/", rule).hostname).toBe("127.0.0.1")
    expect(checkPageUrl("http://0x7f.1/", rule).hostname).toBe("127.0.0.1")
    expect(checkPageUrl("http://[::ffff:127.0.0.1]/", rule).hostname).toBe("[::ffff:7f00:1]")
  })

  test("checks the order: scheme, then credentials, then host", () => {
    expect(refusal("ftp://user@example.test/").code).toBe("invalid_argument")
    expect(refusal("http://user@example.test/").code).toBe("invalid_argument")
    expect(refusal("http://example.test/").code).toBe("forbidden")
  })
})
