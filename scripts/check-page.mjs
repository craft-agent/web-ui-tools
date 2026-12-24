/** Checks real pages through the built command line: exit 0 passed, 1 failed, 2 not run. */
import { existsSync } from "node:fs"
import { checkAccessibility } from "./check-page-accessibility.mjs"
import { checkPages } from "./check-page-basics.mjs"
import { CLI } from "./check-page-call.mjs"
import { checkCompare } from "./check-page-compare.mjs"
import { checkFailedPages } from "./check-page-failed.mjs"
import { serve } from "./check-page-fixtures.mjs"
import { checkFocus } from "./check-page-focus.mjs"
import { checkScreenshots } from "./check-page-screenshots.mjs"
import { EXIT_FAILED, check, failures, listen, notRun, stateDir } from "./check-shared.mjs"

if (!existsSync(CLI)) notRun("dist/cli.js is missing; run pnpm run build.")

const lazyRequests = []
const server = serve(lazyRequests)
try {
  const port = await listen(server)
  const origin = `http://localhost:${port}`
  const dir = stateDir(process.argv.slice(2), process.env)
  await checkPages(dir, origin, lazyRequests)
  await checkFailedPages(dir, origin)
  await checkAccessibility(dir, origin)
  await checkFocus(dir, origin)
  await checkScreenshots(dir, origin)
  await checkCompare(dir, origin)
} catch (error) {
  check("the pages could be checked", false, error.message)
} finally {
  server.close()
}
if (failures.length > 0) process.exitCode = EXIT_FAILED
