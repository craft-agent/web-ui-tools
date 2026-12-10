import { afterEach, describe, expect, test } from "bun:test"
import { removeTempDirs } from "../../engine/engine.testing"
import { DESKTOP, HOME_URL, checkStepResults, checked, imagesResult, loadReply, stepError } from "../check.testing"

afterEach(removeTempDirs)

const LOAD = { page: "home", viewport: DESKTOP, color_scheme: "light" } as const
const FINDING = { ...LOAD, check: "images" } as const

describe("images", () => {
  test("joins broken images by URL and reports loading images and data URLs", async () => {
    const missing = `${HOME_URL}missing.png`
    const slow = `${HOME_URL}slow.png`
    const data = "data:image/png;base64,broken"
    const result = await checked([
      loadReply(1, {
        steps: checkStepResults({
          images: imagesResult({
            broken: [
              { selector: "#first", url: missing },
              { selector: "#second", url: missing },
              { selector: "#data", url: data },
            ],
            brokenMore: 5,
            loading: [{ selector: "#slow", url: slow }],
            loadingMore: 2,
          }),
        }),
      }),
    ])
    expect(result.findings).toEqual([
      { ...FINDING, rule: "image_broken", severity: "fail", selector: "#first", excerpt: missing, count: 2 },
      { ...FINDING, rule: "image_broken", severity: "fail", selector: "#data", excerpt: data },
      { ...FINDING, rule: "image_loading", severity: "warn", selector: "#slow", excerpt: slow },
    ])
    expect(result.counts.images).toEqual({ fail: 7, warn: 3 })
    expect(result.cut).toEqual({ findings: 7 })
  })

  test("omits a broken image on a blocked host and port, not an image on another port", async () => {
    const host = "assets.example.com"
    const blocked = [{ host, port: 443, count: 1, kinds: ["image"] }]
    const otherPort = `https://${host}:8443/image.png`
    const result = await checked([
      loadReply(1, {
        blocked,
        steps: checkStepResults({
          images: imagesResult({
            broken: [
              { selector: "#blocked", url: `https://${host}/image.png` },
              { selector: "#other-port", url: otherPort },
            ],
          }),
        }),
      }),
    ])
    expect(result.blocked).toEqual(blocked)
    expect(result.findings).toEqual([
      { ...FINDING, rule: "image_broken", severity: "fail", selector: "#other-port", excerpt: otherPort },
    ])
    expect(result.counts.images).toEqual({ fail: 1, warn: 0 })
  })

  test("a failed step leaves the check out of checks and counts", async () => {
    const result = await checked([
      loadReply(1, { steps: checkStepResults({ images: stepError("decoding was stopped") }) }),
    ])
    expect(result.not_run).toEqual([
      { ...LOAD, check: "images", reason: "check_failed", detail: "decoding was stopped" },
    ])
    expect(result.checks).toEqual(["overflow", "accessibility", "focus", "errors", "requests"])
    expect(result.counts.images).toBeUndefined()
  })
})
