import { NO_BROWSER_SANDBOX_OPTION, isSandboxFailure } from "../core/engine/sandbox"

/** What a load's detail and a step's error say when the run's time is up. */
export const TIME_UP = "The run's time was up."

/** The name the library gives the error of an operation that outlived its timeout. */
const TIMEOUT_ERROR_NAME = "TimeoutError"

/** The first line of a text, trimmed. */
export function firstLine(text: string): string {
  return text.split(/\r?\n/, 1)[0].trim()
}

/** The first line of an error's message, or of the text of anything else that was thrown. */
export function errorLine(error: unknown): string {
  const line = firstLine(error instanceof Error ? error.message : String(error))
  return line === "" && error instanceof Error ? error.name : line
}

/** What a run says when the browser could not set up its sandbox: what a person does about it. */
const SANDBOX_FAILURE_LINE = `the browser could not set up its sandbox. Run it as a user who is not root, and where the system restricts user namespaces (on Ubuntu 23.10 and later, kernel.apparmor_restrict_unprivileged_userns) lift the restriction; or turn on the ${NO_BROWSER_SANDBOX_OPTION} setting, which starts it without one.`

/** The line a failed run is reported by: the sandbox sentence when the error's message holds the library's sandbox failure on any line, else `errorLine`. */
export function runFailureLine(error: unknown): string {
  return error instanceof Error && isSandboxFailure(error.message) ? SANDBOX_FAILURE_LINE : errorLine(error)
}

/** Whether the error is the library's timeout. */
export function isTimeoutError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === TIMEOUT_ERROR_NAME
}

/**
 * The result of `start()`, or a timeout error when it takes longer than `ms` milliseconds; nothing is started when
 * `ms` is not positive. What `start` began is not stopped, only left behind.
 */
export function withTimeout<T>(start: () => Promise<T>, ms: number): Promise<T> {
  const timeout = () => Object.assign(new Error(TIME_UP), { name: TIMEOUT_ERROR_NAME })
  if (ms <= 0) return Promise.reject(timeout())
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(timeout()), ms)
    Promise.resolve()
      .then(start)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
  })
}

/**
 * A wait that is over once it has run for `ms` milliseconds in all: it runs from `run` to `hold`, and stands still
 * otherwise. Calling `run` while it runs, or `hold` while it stands, does nothing.
 */
export function allowance(ms: number): { over: Promise<void>; run: () => void; hold: () => void } {
  let left = ms
  let ended = false
  let running: { handle: ReturnType<typeof setTimeout>; since: number } | undefined
  let end: () => void
  const over = new Promise<void>((resolve) => {
    end = resolve
  })
  const run = () => {
    if (ended || running !== undefined) return
    const finish = () => {
      ended = true
      running = undefined
      end()
    }
    running = { handle: setTimeout(finish, Math.max(0, left)), since: performance.now() }
  }
  const hold = () => {
    if (running === undefined) return
    clearTimeout(running.handle)
    left -= performance.now() - running.since
    running = undefined
  }
  return { over, run, hold }
}

/** Runs the action and drops its failure: for what ends a thing that is already over, such as closing a page. */
export async function attempt(action: () => Promise<unknown>): Promise<void> {
  try {
    await action()
  } catch {
    // Nothing is left to do about it, and the reply does not depend on it.
  }
}
