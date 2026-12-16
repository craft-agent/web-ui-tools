import { fileURLToPath } from "node:url"
import { REQUESTS as capture } from "./requests-capture.mjs"
import { REQUESTS as design } from "./requests-design.mjs"
import { REQUESTS as image } from "./requests-image.mjs"
import { REQUESTS as motion } from "./requests-motion.mjs"
import { REQUESTS as page } from "./requests-page.mjs"

/** Every request, in a fixed order. */
export const REQUESTS = [...page, ...image, ...design, ...motion, ...capture]

/** The project every request is asked in: the directory that is copied into a session's working directory. */
export const PROJECT = fileURLToPath(new URL("project", import.meta.url))
