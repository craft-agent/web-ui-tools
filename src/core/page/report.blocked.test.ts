import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../engine/engine.testing"
import { DESKTOP, PHONE, checkArgs, checked, loadReply, pointsOf } from "./check.testing"
import { MAX_BLOCKED, MAX_EXCERPT } from "./limits"
import type { DriverLoadReply } from "./protocol"

afterEach(removeTempDirs)

const TWO_LOADS = checkArgs({ viewports: [DESKTOP, PHONE] })

function blocked(host: string, port: number, count: number, kinds: string[] = []): DriverLoadReply["blocked"][number] {
  return { host, port, count, kinds }
}

function hostsNamed(prefix: string, count: number): DriverLoadReply["blocked"] {
  return Array.from({ length: count }, (_, index) => blocked(`${prefix}${index}.example.test`, 443, 1))
}

describe("the blocked hosts", () => {
  test("are joined by host and port across loads, with their counts summed and their kinds united and sorted", async () => {
    const result = await checked(
      [
        loadReply(1, {
          blocked: [blocked("cdn.example.com", 443, 2, ["script", "image"]), blocked("a.example.com", 443, 1)],
        }),
        loadReply(2, {
          blocked: [blocked("cdn.example.com", 443, 3, ["font", "image"]), blocked("cdn.example.com", 8443, 1)],
        }),
      ],
      TWO_LOADS,
    )
    expect(result.blocked).toEqual([
      blocked("cdn.example.com", 443, 5, ["font", "image", "script"]),
      blocked("a.example.com", 443, 1),
      blocked("cdn.example.com", 8443, 1),
    ])
    expect(result.cut).toBeUndefined()
  })

  test("come most requested first, then by host, then by port", async () => {
    const result = await checked([
      loadReply(1, {
        blocked: [
          blocked("b.example.com", 80, 2),
          blocked("a.example.com", 8080, 2),
          blocked("a.example.com", 80, 2),
          blocked("z.example.com", 80, 9),
          blocked("c.example.com", 80, 1),
        ],
      }),
    ])
    expect(result.blocked.map(({ host, port }) => `${host}:${port}`)).toEqual([
      "z.example.com:80",
      "a.example.com:80",
      "a.example.com:8080",
      "b.example.com:80",
      "c.example.com:80",
    ])
  })

  test("are no findings, and change no count", async () => {
    const result = await checked([loadReply(1, { blocked: [blocked("cdn.example.com", 443, 4, ["script"])] })])
    expect(result.findings).toEqual([])
    expect(result.counts).toEqual({
      overflow: { fail: 0, warn: 0 },
      accessibility: { fail: 0, warn: 0 },
      focus: { fail: 0, warn: 0 },
      errors: { fail: 0, warn: 0 },
      requests: { fail: 0, warn: 0 },
      images: { fail: 0, warn: 0 },
    })
  })

  test(`are at most ${MAX_BLOCKED}, and cut counts the hosts left out and the driver's own`, async () => {
    const result = await checked(
      [
        loadReply(1, { blocked: hostsNamed("a", 40) }),
        loadReply(2, { blocked: hostsNamed("b", 40), cut: { blocked: 5 } }),
      ],
      TWO_LOADS,
    )
    expect(result.blocked).toHaveLength(MAX_BLOCKED)
    expect(result.cut).toEqual({ blocked: 80 - MAX_BLOCKED + 5 })
  })

  test("keep the busiest hosts when the list is cut", async () => {
    const busy = blocked("zzz.example.test", 443, 99)
    const result = await checked([loadReply(1, { blocked: [...hostsNamed("a", 49), busy] })])
    expect(result.blocked[0]).toEqual(busy)
    expect(result.cut).toBeUndefined()
    const more = await checked(
      [loadReply(1, { blocked: [...hostsNamed("a", 49), busy] }), loadReply(2, { blocked: hostsNamed("b", 2) })],
      TWO_LOADS,
    )
    expect(more.blocked[0]).toEqual(busy)
    expect(more.cut).toEqual({ blocked: 2 })
  })

  test("cut the text of a host and a kind a page gave to an excerpt", async () => {
    const [entry] = (await checked([loadReply(1, { blocked: [blocked("h".repeat(400), 443, 1, ["k".repeat(300)])] })]))
      .blocked
    expect(pointsOf(entry!.host)).toBe(MAX_EXCERPT)
    expect(pointsOf(entry!.kinds[0]!)).toBe(MAX_EXCERPT)
  })

  test("keep a sum of absurd counts within the whole numbers a result holds", async () => {
    const huge = blocked("cdn.example.com", 443, Number.MAX_SAFE_INTEGER)
    const result = await checked(
      [loadReply(1, { blocked: [huge] }), loadReply(2, { blocked: [huge], cut: { blocked: Number.MAX_SAFE_INTEGER } })],
      TWO_LOADS,
    )
    expect(result.blocked[0]!.count).toBe(Number.MAX_SAFE_INTEGER)
    expect(result.cut).toEqual({ blocked: Number.MAX_SAFE_INTEGER })
  })

  test("count nothing below zero", async () => {
    const result = await checked([loadReply(1, { blocked: [blocked("cdn.example.com", 443, -4)] })])
    expect(result.blocked[0]!.count).toBe(0)
  })
})
