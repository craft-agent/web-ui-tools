import { describe, expect, test } from "bun:test"
import { sameAddress } from "./address"

describe("sameAddress", () => {
  test.each([
    ["http://localhost:3000", "http://localhost:3000/"],
    ["http://LOCALHOST:3000/Path", "http://localhost:3000/Path"],
    ["http://localhost:80/a", "http://localhost/a"],
    ["http://localhost:3000/a|b^c", "http://localhost:3000/a%7Cb%5Ec"],
    ["http://localhost:3000/a b?c d#e f", "http://localhost:3000/a%20b?c%20d#e%20f"],
    ["http://localhost:3000/ä", "http://localhost:3000/%C3%A4"],
    ["http://localhost:3000/a/../b/./c", "http://localhost:3000/b/c"],
    ["  http://localhost:3000/padded  ", "http://localhost:3000/padded"],
    ["http://127.1:3000/", "http://127.0.0.1:3000/"],
    ["http://localhost:3000/q?it's", "http://localhost:3000/q?it%27s"],
    ["http://localhost:3000/it's", "http://localhost:3000/it%27s"],
    ["not a url", "not a url"],
  ])("%j and %j are one address", (one, other) => {
    expect(sameAddress(one, other)).toBe(true)
  })

  test.each([
    ["http://localhost:3000/a", "http://localhost:3000/a/"],
    ["http://localhost:3000/a", "http://localhost:3000/a#top"],
    ["http://localhost:3000/a", "http://localhost:3000/a?x=1"],
    ["http://localhost:3000/a?x=1", "http://localhost:3000/a?x=2"],
    ["http://localhost:3000/a#one", "http://localhost:3000/a#two"],
    ["http://localhost:3000/A", "http://localhost:3000/a"],
    ["http://localhost:3000/a%2Fb", "http://localhost:3000/a/b"],
    ["http://localhost:3000/a", "http://127.0.0.1:3000/a"],
    ["http://localhost:3000/a", "http://localhost:3001/a"],
    ["http://localhost:3000/a", "https://localhost:3000/a"],
    ["http://localhost:3000/", "about:blank"],
    ["not a url", "another text"],
  ])("%j and %j are two addresses", (one, other) => {
    expect(sameAddress(one, other)).toBe(false)
  })

  test("compares a text that is no URL as it is, whatever it holds", () => {
    const loneSurrogate = "\ud800 is no URL"
    expect(sameAddress(loneSurrogate, loneSurrogate)).toBe(true)
    expect(sameAddress(loneSurrogate, "http://localhost:3000/")).toBe(false)
  })
})
