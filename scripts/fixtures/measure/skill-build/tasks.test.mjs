import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { CASE_NAME } from "../../../measure-skill-cases.mjs"
import { PREVIEW_PLACEHOLDER } from "../../../measure-skill-serve.mjs"
import { PROJECTS, TASKS } from "./index.mjs"

/** The directory of the package's skills. */
const SKILLS_DIR = fileURLToPath(new URL("../../../../skills", import.meta.url))
/** The package's skills: the directories that hold a `SKILL.md`. */
const SKILLS = readdirSync(SKILLS_DIR).filter((name) => existsSync(join(SKILLS_DIR, name, "SKILL.md")))
/** The kinds of task, each with two tasks. */
const KINDS = ["direction", "redesign", "motion"]
/** The languages of the requests, each with three tasks. */
const LANGUAGES = ["en", "ja"]
/** What a request must not hold: the package's tools and the words that name what the tasks measure. */
const FORBIDDEN = /webui_|skill|prefers-reduced-motion|reduced motion/i
/** The kana, which a request in Japanese holds and a request in English does not. */
const KANA = /[぀-ヿ]/
/** What a probe's `within` is: `#` and an id. */
const WITHIN = /^#([A-Za-z][\w-]*)$/
/** The triggers a probe may have. */
const TRIGGERS = ["enter", "press"]

describe("tasks for the build measurement", () => {
  test("there are six tasks with unique ids, two of each kind and three in each language", () => {
    expect(TASKS.length).toBe(6)
    expect(new Set(TASKS.map((task) => task.id)).size).toBe(6)
    for (const kind of KINDS) expect(TASKS.filter((task) => task.kind === kind).length).toBe(2)
    for (const language of LANGUAGES) expect(TASKS.filter((task) => task.language === language).length).toBe(3)
  })

  for (const task of TASKS) {
    test(`${task.id} is well formed`, () => {
      expect(task.id).toMatch(CASE_NAME)
      expect(KINDS).toContain(task.kind)
      expect(task.source).toBe("blind")
      expect(SKILLS).toContain(task.skill)
      expect(task.start.trim().length).toBeGreaterThan(0)
    })

    test(`${task.id} has a project that holds its page and the placeholder of its preview`, () => {
      const project = join(PROJECTS, task.project)
      expect(existsSync(join(project, task.page))).toBe(true)
      expect(readFileSync(join(project, "README.md"), "utf8")).toContain(PREVIEW_PLACEHOLDER)
    })

    test(`${task.id} has a request that speaks of the README and names neither a tool nor a skill`, () => {
      expect(task.request.trim().length).toBeGreaterThan(0)
      expect(task.request).toContain("README")
      expect(task.request).not.toMatch(FORBIDDEN)
      for (const skill of SKILLS) expect(task.request).not.toContain(skill)
    })

    test(`${task.id} has a request in its language`, () => {
      expect(KANA.test(task.request)).toBe(task.language === "ja")
    })

    test(`${task.id} has translations only into other languages, each a text and a Japanese one with kana`, () => {
      for (const [language, text] of Object.entries(task.translations ?? {})) {
        expect(language).not.toBe(task.language)
        expect(typeof text).toBe("string")
        expect(text.trim().length).toBeGreaterThan(0)
        if (language === "ja") expect(KANA.test(text)).toBe(true)
      }
    })

    test(`${task.id} has a probe when it is a motion task, and only then`, () => {
      if (task.kind !== "motion") return expect(task.probe).toBeUndefined()
      expect(TRIGGERS).toContain(task.probe.trigger)
      const [, id] = WITHIN.exec(task.probe.within) ?? []
      expect(id).toBeDefined()
      expect(readFileSync(join(PROJECTS, task.project, task.page), "utf8")).toContain(`id="${id}"`)
    })
  }
})
