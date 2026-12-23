import { describe, expect, test } from "bun:test"
import { DESKTOP, HOME_URL, PHONE, loadReply } from "./check.testing"
import { MAX_EXCERPT } from "./limits"
import { planLoads } from "./plan"
import { redirectedOf } from "./redirected"

const { loads } = planLoads(
  {
    pages: [
      { name: "home", url: HOME_URL },
      { name: "about", url: `${HOME_URL}about` },
    ],
    viewports: [DESKTOP, PHONE],
    color_schemes: ["light"],
  },
  undefined,
)
const LANDED = `${HOME_URL}landed`

describe("redirectedOf", () => {
  test("lists the loads that ended elsewhere, in the plan's order, and none that stayed", () => {
    const replies = [
      loadReply(1, { redirected_to: LANDED }),
      loadReply(2),
      loadReply(3),
      loadReply(4, { redirected_to: `${HOME_URL}login` }),
    ]
    expect(redirectedOf(loads, replies)).toEqual([
      { page: "home", viewport: DESKTOP, color_scheme: "light", url: LANDED },
      { page: "about", viewport: PHONE, color_scheme: "light", url: `${HOME_URL}login` },
    ])
  })

  test("cuts a long address to an excerpt", () => {
    const replies = [loadReply(1, { redirected_to: `${HOME_URL}${"a".repeat(MAX_EXCERPT)}` })]
    const [entry] = redirectedOf(loads.slice(0, 1), replies)
    expect(Array.from(entry!.url)).toHaveLength(MAX_EXCERPT)
    expect(entry!.url.endsWith("…")).toBe(true)
  })

  test("lists a load that did not get ready", () => {
    const replies = [loadReply(1, { outcome: "load_failed", redirected_to: LANDED })]
    expect(redirectedOf(loads.slice(0, 1), replies)).toEqual([
      { page: "home", viewport: DESKTOP, color_scheme: "light", url: LANDED },
    ])
  })
})
