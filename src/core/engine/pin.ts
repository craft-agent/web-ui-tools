/** The library that drives the browser, as the registry names it. */
export const LIBRARY_NAME = "playwright-core"
/** The one version of the library a release installs; `engine/package-lock.json` names the same. */
export const LIBRARY_VERSION = "1.65.2"
/** The accessibility rules the page check runs, as the registry names them. */
export const RULES_NAME = "axe-core"
/** The one version of the rules a release installs; `engine/package-lock.json` names the same. */
export const RULES_VERSION = "4.14.1"
/** The browser, as the library's `browsers.json` names it. */
export const BROWSER_NAME = "chromium-headless-shell"
/** The build of the browser that LIBRARY_VERSION names. */
export const BROWSER_REVISION = "1255"
/** The version the build of BROWSER_REVISION reports when it starts. */
export const BROWSER_VERSION = "159.0.8154.6"
/** The platforms the browser has a build for, as `<os>-<arch>` in Node's names. */
export const ENGINE_PLATFORMS: readonly string[] = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"]
