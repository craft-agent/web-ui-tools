import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const DRIVER = fileURLToPath(new URL("../dist/driver.js", import.meta.url))
const EXIT_UNREAD = 2
/** What the driver is given that it cannot read, and what each is. */
const UNREADABLE = [
  ["{}", "a request with nothing in it"],
  ["", "an empty standard input"],
]

function expect(condition, message) {
  if (!condition) throw new Error(message)
}

function driver(input) {
  return spawnSync(process.execPath, [DRIVER], { encoding: "utf8", input, stdio: "pipe" })
}

/** The driver reads one request and starts no browser for one it cannot read: it exits 2 with one line of its own. */
function rejectsAnUnreadableRequest(input, what) {
  const run = driver(input)
  expect(run.status === EXIT_UNREAD, `Expected exit ${EXIT_UNREAD} for ${what}, got ${run.status}: ${run.stderr}`)
  expect(run.stdout === "", `Expected nothing on stdout for ${what}, got: ${run.stdout}`)
  const lines = run.stderr.split("\n").filter(Boolean)
  expect(lines.length === 1, `Expected one line on stderr for ${what}, got: ${run.stderr}`)
  console.log(`${what} exits ${EXIT_UNREAD}: ${lines[0]}`)
}

try {
  for (const [input, what] of UNREADABLE) rejectsAnUnreadableRequest(input, what)
} catch (error) {
  console.error(error)
  process.exit(1)
}
