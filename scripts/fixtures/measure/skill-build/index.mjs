import { fileURLToPath } from "node:url"
import tasks from "./tasks.mjs"

/** Every task, those for the design skill first. */
export const TASKS = tasks

/** The absolute path of the directory that holds each task's starting project. */
export const PROJECTS = fileURLToPath(new URL("projects", import.meta.url))
