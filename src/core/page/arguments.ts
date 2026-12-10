import { z } from "zod"
import { MAX_WAIT_FOR_LENGTH } from "./protocol"
import { COLOR_SCHEMES, DEFAULT_COLOR_SCHEMES, DEFAULT_VIEWPORTS, MAX_COLOR_SCHEMES, MAX_VIEWPORTS } from "./viewport"

/** How many pages one call names at most. */
export const MAX_PAGES = 10
/** How many characters a page's name has at most. */
export const MAX_PAGE_NAME = 40
/** How many characters a page's address has at most. */
const MAX_URL_LENGTH = 2_048
/** How many characters one viewport's text has at most. */
const MAX_VIEWPORT_TEXT = 20

/** The pages of a call, each with its name and address. */
export const pagesArgument = z
  .array(
    z.strictObject({
      name: z
        .string()
        .min(1)
        .max(MAX_PAGE_NAME)
        .regex(/^[a-z0-9_-]+$/)
        .describe(
          "Your name for the page: lowercase letters, digits, - and _, unique in the call. Findings and file names carry it.",
        ),
      url: z
        .string()
        .min(1)
        .max(MAX_URL_LENGTH)
        .describe(
          "The page's address, http or https, on a host the page_hosts setting allows, with no user name or password.",
        ),
    }),
  )
  .min(1)
  .max(MAX_PAGES)
  .describe(
    `The pages to load, at most ${MAX_PAGES}, each {"name": "home", "url": "http://localhost:3000/"}; every page is loaded at every viewport and color scheme.`,
  )

/** The viewports to load every page at; the setting decides when it is left out. */
export const viewportsArgument = z
  .array(z.string().min(1).max(MAX_VIEWPORT_TEXT))
  .min(1)
  .max(MAX_VIEWPORTS)
  .optional()
  .describe(
    `Each <width>x<height>, with -touch after it for a touch device ("375x812-touch"); at most ${MAX_VIEWPORTS}. Left out, the viewports setting decides (by default ${DEFAULT_VIEWPORTS.join(" and ")}).`,
  )

/** The color schemes to load every page in; the setting decides when it is left out. */
export const colorSchemesArgument = z
  .array(z.enum(COLOR_SCHEMES))
  .min(1)
  .max(MAX_COLOR_SCHEMES)
  .optional()
  .describe(
    `light, dark or both; left out, the color_schemes setting decides (by default ${DEFAULT_COLOR_SCHEMES.join(" and ")}).`,
  )

/** The selector every page must show before it counts as ready. */
export const waitForArgument = z
  .string()
  .min(1)
  .max(MAX_WAIT_FOR_LENGTH)
  .optional()
  .describe("A CSS selector every page must show before it counts as ready.")
