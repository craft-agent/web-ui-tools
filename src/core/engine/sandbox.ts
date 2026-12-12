/** The name of the setting that starts the browser without its sandbox. */
export const NO_BROWSER_SANDBOX_OPTION = "no_browser_sandbox"

/** The line the library puts first in the log of a browser that could not set up its sandbox. */
const SANDBOX_FAILURE_MARKER = "Chromium sandboxing failed!"

/** Whether the text, such as a launch error's message or a start's standard error, says the browser could not set up its sandbox. */
export function isSandboxFailure(text: string): boolean {
  return text.includes(SANDBOX_FAILURE_MARKER)
}
