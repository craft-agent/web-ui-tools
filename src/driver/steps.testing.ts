import { afterEach, beforeEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { JsonValue } from "../core/errors"
import type { DriverStep } from "../core/page/protocol"
import { fakeLibrary, type FakePage, type PageScript } from "./library.testing"
import { PAGE_URL as URL } from "./request.testing"
import type { StepEnv } from "./steps"

/** An evaluate step of the script on the argument. */
export const evaluate = (script: string, arg?: JsonValue): DriverStep => ({ kind: "evaluate", script, arg })

/**
 * Gives the calling test file a scratch directory for each test, and a way to make a page its script is told to with
 * the environment of steps on it.
 */
export function useSteps() {
  let scratch = ""

  beforeEach(async () => {
    scratch = await mkdtemp(join(tmpdir(), "driver-steps-"))
  })

  afterEach(() => rm(scratch, { recursive: true, force: true }))

  async function stepsOn(
    script: PageScript,
    remaining = () => 60_000,
    sources: StepEnv["sources"] = {},
  ): Promise<{ page: FakePage; env: StepEnv }> {
    const fakes = fakeLibrary({ scripts: { [URL]: script } })
    const context = await fakes.browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      colorScheme: "light",
      reducedMotion: "no-preference",
      hasTouch: false,
      isMobile: false,
      acceptDownloads: false,
    })
    const page = (await context.newPage()) as FakePage
    await page.goto(URL, { waitUntil: "load", timeout: 1 })
    return { page, env: { page, scratchDir: scratch, sources, remaining } }
  }

  return { stepsOn, scratch: () => scratch }
}
