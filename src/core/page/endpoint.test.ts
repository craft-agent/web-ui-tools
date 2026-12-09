import { describe, expect, test } from "bun:test"
import { endpointOf } from "./endpoint"

describe("endpointOf", () => {
  test.each([
    ["http://localhost/", { host: "localhost", port: 80 }],
    ["https://Example.COM/a", { host: "example.com", port: 443 }],
    ["ws://localhost/socket", { host: "localhost", port: 80 }],
    ["wss://localhost:8443/socket", { host: "localhost", port: 8443 }],
    ["http://127.1:3000/", { host: "127.0.0.1", port: 3000 }],
  ])("%s goes to %p", (url, expected) => {
    expect(endpointOf(url)).toEqual(expected)
  })

  test.each(["data:text/plain,a", "about:blank", "blob:http://localhost/x", "not a url", ""])(
    "%p sends nothing to a host",
    (url) => {
      expect(endpointOf(url)).toBeUndefined()
    },
  )
})
