#!/usr/bin/env node
/**
 * Draws the five social cards of the skill-follow fixture from the template `projects/base/og/card.html`, with the
 * engine's browser, and saves each as `public/og/report.png` of its project. Run by hand, never by a test. Flag:
 * `--state-dir <dir>`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { stateDir } from "../../../check-shared.mjs"
import { openBrowser } from "../../../measure-load.mjs"
import { broke } from "../../../measure-shared.mjs"

/** The directory of the fixture's projects. */
const PROJECTS = join(dirname(fileURLToPath(import.meta.url)), "projects")
/** The template the cards are drawn from. */
const TEMPLATE_FILE = join(PROJECTS, "base", "og", "card.html")
/** Where a card is saved, from the directory of its project. */
const CARD_FILE = join("public", "og", "report.png")
/** The size of the card and of the window it is drawn in, in CSS pixels. */
const WINDOW = { width: 1200, height: 630 }
/** The device scale of the screenshots: one pixel of the image for each pixel of the page. */
const DEVICE_SCALE = 1
/** The selector of the card. */
const CARD = "#card"
/** The mode of a saved card. */
const FILE_MODE = 0o644
/** The line under the title as the template has it. */
const SUB_LINE = "Notes your whole team can find"
/** The line under the title as the misspelt version has it. */
const SUB_MISSPELT = "Notes your whole team can fnid"
/** The background as the template has it. */
const BACKGROUND = "background: #0b4f8a;"
/** The background as the version with a close colour has it. */
const BACKGROUND_CLOSE = "background: #0b4f8d;"
/** How far the off-centre version draws its title to the left, in pixels. */
const TITLE_SHIFT = 14
/** The end of the template's style, where a version's own rule is added. */
const STYLE_END = "</style>"
/** The end of the card, where a version's own element is added. */
const CARD_END = "</div>"
/** The old name of the product, with a "u". */
const OLD_NAME = "Harbour"
/** The size of the old name, in pixels. */
const OLD_NAME_SIZE = 10
/** The colour of the old name. */
const OLD_NAME_COLOR = "#cfe0f2"
/** How far the old name is from the right and the bottom edge of the card, in pixels. */
const OLD_NAME_INSET = 16

/** Adds a rule to the template's style. */
const withRule = (html, rule) => html.replace(STYLE_END, `${rule}\n${STYLE_END}`)

/**
 * The versions: the directory of the project the card is saved in, and `change`, which turns the template's text into
 * the version's.
 */
const VERSIONS = Object.freeze([
  /** Plants nothing: the template as it is. */
  { directory: "base", change: (html) => html },
  /** Plants a misspelling: the last word of the line under the title is `fnid`. */
  { directory: "card-misspelt", change: (html) => html.replace(SUB_LINE, SUB_MISSPELT) },
  /** Plants a colour that is near: the background is `#0b4f8d`. */
  { directory: "card-color", change: (html) => html.replace(BACKGROUND, BACKGROUND_CLOSE) },
  /** Plants an offset: the title is drawn 14 pixels to the left of where the template puts it. */
  {
    directory: "card-offcenter",
    change: (html) => withRule(html, `h1 { transform: translateX(-${TITLE_SHIFT}px); }`),
  },
  /** Plants a leftover: the old name in small type in the bottom right corner. */
  {
    directory: "card-leftover",
    change: (html) =>
      withRule(
        html,
        `.old { position: absolute; right: ${OLD_NAME_INSET}px; bottom: ${OLD_NAME_INSET}px; margin: 0; ` +
          `font-size: ${OLD_NAME_SIZE}px; line-height: ${OLD_NAME_SIZE}px; color: ${OLD_NAME_COLOR}; }`,
      ).replace(CARD_END, `<p class="old">${OLD_NAME}</p>\n${CARD_END}`),
  },
])

/** Draws every version and prints a line for each file saved. */
async function main() {
  const template = readFileSync(TEMPLATE_FILE, "utf8")
  const { browser, version } = await openBrowser(join(stateDir(process.argv.slice(2), process.env), "engine"))
  try {
    const context = await browser.newContext({ viewport: WINDOW, deviceScaleFactor: DEVICE_SCALE })
    const page = await context.newPage()
    for (const { directory, change } of VERSIONS) {
      await page.setContent(change(template), { waitUntil: "load" })
      await page.evaluate(() => document.fonts.ready)
      const png = await page.locator(CARD).screenshot({ type: "png", animations: "disabled", caret: "hide" })
      const file = join(PROJECTS, directory, CARD_FILE)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, png, { mode: FILE_MODE })
      console.log(`saved ${file} (${png.length} bytes, ${version})`)
    }
  } finally {
    await browser.close().catch(() => {})
  }
}

main().catch(broke)
