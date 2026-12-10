import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const NAME = "web-ui-tools"
const EXIT_NOT_RUN = 2

/** The checkout whose built files the checks run. */
export const ROOT = fileURLToPath(new URL("..", import.meta.url))
/** The exit code when at least one check failed. */
export const EXIT_FAILED = 1
/** A host no rule of these checks holds; nothing is ever asked to resolve it. */
export const OUTSIDE = "outside.test"
/** A valid one-pixel PNG for a page's image. */
export const ONE_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
)

/** The names of the checks that failed in this run. */
export const failures = []

/** Prints a check's verdict and records a failure. */
export function check(what, passed, detail = "") {
  console.log(`${passed ? "ok    " : "FAILED"} ${what}${passed || detail === "" ? "" : `: ${detail}`}`)
  if (!passed) failures.push(what)
}

/** Ends a check that cannot run without the build or the engine. */
export function notRun(reason) {
  console.error(`not run: ${reason}`)
  process.exit(EXIT_NOT_RUN)
}

/** The state directory: `--state-dir`, else the setting's variable, else its default. */
export function stateDir(argv, env) {
  const flag = argv.indexOf("--state-dir")
  const given = flag === -1 ? env.WEB_UI_TOOLS_STATE_DIR : argv[flag + 1]
  if (given) return resolve(given)
  const stateHome =
    env.XDG_STATE_HOME && isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : join(homedir(), ".local", "state")
  return join(stateHome, NAME)
}

/** Starts a server on loopback and gives the port assigned to it. */
export const listen = (server) =>
  new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)))
