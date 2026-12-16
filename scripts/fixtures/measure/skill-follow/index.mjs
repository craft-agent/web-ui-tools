import { fileURLToPath } from "node:url"
import image from "./tasks-image.mjs"
import page from "./tasks-page.mjs"

/** Every task, those for the page skill first. */
export const TASKS = [...page, ...image]

/** The absolute path of the directory that holds the directories a task's project is made of. */
export const PROJECTS = fileURLToPath(new URL("projects", import.meta.url))
