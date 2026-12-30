import {
  MAX_COLOR_SCHEMES,
  MAX_IMAGE_DIRS,
  MAX_OCR_LANGUAGES,
  MAX_PAGE_HOSTS,
  MAX_THRESHOLD,
  MAX_VIEWPORTS,
  type OptionSpec,
} from "./core"

/** What makes this package itself; a project made from the starter sets these once (the setup script does). */
export const PROJECT = {
  /** The plugin, MCP server and program name. */
  name: "web-ui-tools",
  /** The command line the Hermes plugin calls. */
  cli: "web-ui-tools-cli",
  /** Every tool ID starts with `<toolPrefix>_`. */
  toolPrefix: "webui",
  /** Every setting's environment variable is `<envPrefix>_<SETTING>`. */
  envPrefix: "WEB_UI_TOOLS",
  /** The toolsets, in the order `all` lists them. */
  toolsets: ["page", "image"] as readonly string[],
  /** The toolsets on when a setting names none. */
  defaultToolsets: ["page", "image"] as readonly string[],
  /** The package's own settings, which the tools themselves read: each snake_case name and its type, with bounds when it needs them. */
  options: {
    state_dir: "path",
    output_dir: "path",
    image_dirs: { type: "paths", max: MAX_IMAGE_DIRS },
    compare_threshold: { type: "number", integer: true, min: 0, max: MAX_THRESHOLD },
    page_hosts: { type: "list", max: MAX_PAGE_HOSTS },
    /** Starts the browser without Chromium's sandbox, for a system that cannot give it one; unset, the sandbox is on. */
    no_browser_sandbox: "boolean",
    viewports: { type: "list", max: MAX_VIEWPORTS },
    color_schemes: { type: "list", max: MAX_COLOR_SCHEMES },
    tesseract_path: { type: "paths", max: 1 },
    ocr_program: { type: "paths", max: 1 },
    ocr_languages: { type: "list", max: MAX_OCR_LANGUAGES },
  } as Readonly<Record<string, OptionSpec>>,
  /** The environment variables the tools read besides the settings, which Codex forwards to the server after them. One that holds a credential is also in the Hermes plugin's `SECRET_VARIABLES`. */
  toolVariables: ["XDG_STATE_HOME", "TESSDATA_PREFIX"] as readonly string[],
} as const
