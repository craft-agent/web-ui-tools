import { describe, expect, test } from "bun:test"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PREVIEW_PLACEHOLDER } from "../../../measure-skill-serve.mjs"
import { PROJECT, REQUESTS } from "./index.mjs"

/** The directory of the package's skills. */
const SKILLS_DIR = fileURLToPath(new URL("../../../../skills", import.meta.url))
/** The package's skills: the directories that hold a `SKILL.md`. */
const SKILLS = readdirSync(SKILLS_DIR).filter((name) => existsSync(join(SKILLS_DIR, name, "SKILL.md")))
/** The description of a skill: the line of its front matter that holds it. */
const descriptionOf = (skill) =>
  readFileSync(join(SKILLS_DIR, skill, "SKILL.md"), "utf8")
    .split("\n")
    .find((line) => line.startsWith("description:"))

describe("requests for the skills", () => {
  test("there are 80 requests with unique ids", () => {
    expect(REQUESTS.length).toBe(80)
    expect(new Set(REQUESTS.map((one) => one.id)).size).toBe(80)
  })

  for (const one of REQUESTS) {
    test(`${one.id} is well formed`, () => {
      expect(one.id).toMatch(/^[a-z]+-(for|near)-(en|ja)-\d+$/)
      expect(one.id).toContain(`-${one.kind}-${one.language}-`)
      expect(SKILLS).toContain(one.skill)
      expect(["for", "near"]).toContain(one.kind)
      expect(["en", "ja"]).toContain(one.language)
      expect(["blind", "description", "person"]).toContain(one.source)
      expect(one.request.trim()).toBe(one.request)
      expect(one.request.length).toBeGreaterThan(0)
      expect(one.request).not.toMatch(/\n|^---/)
      if (one.kind === "near") {
        expect([...SKILLS.filter((skill) => skill !== one.skill), "none"]).toContain(one.needs)
        expect(one.why.length).toBeGreaterThan(0)
      } else {
        expect("needs" in one).toBe(false)
        expect("why" in one).toBe(false)
      }
      if (one.source === "description") expect(descriptionOf(one.skill)).toContain(one.phrase)
      else expect("phrase" in one).toBe(false)
    })
  }

  for (const skill of SKILLS) {
    test(`${skill} has requests it is for and near misses, in both languages`, () => {
      const mine = REQUESTS.filter((one) => one.skill === skill)
      for (const kind of ["for", "near"]) {
        for (const language of ["en", "ja"]) {
          expect(mine.filter((one) => one.kind === kind && one.language === language).length).toBeGreaterThanOrEqual(3)
        }
      }
      const near = mine.filter((one) => one.kind === "near")
      expect(near.filter((one) => one.needs === "none").length).toBeGreaterThanOrEqual(2)
      expect(near.filter((one) => one.needs !== "none").length).toBeGreaterThanOrEqual(2)
    })
  }

  test("the project names the address that the measurement replaces", () => {
    expect(readFileSync(join(PROJECT, "README.md"), "utf8")).toContain(PREVIEW_PLACEHOLDER)
    for (const file of ["index.html", "dashboard.html", "styles.css", join("public", "og", "report.png")]) {
      expect(existsSync(join(PROJECT, file))).toBe(true)
    }
  })
})
