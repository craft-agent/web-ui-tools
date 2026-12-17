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
/** The directory every project starts from. */
const BASE = "base"
/** The task with the id. */
const taskOf = (id) => TASKS.find((task) => task.id === id)
/** Whether a grader of a task holds for a message, by its pattern. */
function holds(taskId, graderId, message) {
  const grader = taskOf(taskId).message.find((one) => one.id === graderId)
  return grader.present ? grader.present.test(message) : !grader.absent.test(message)
}
/** Whether a file is in a task's project: in one of its directories. */
const inProject = (task, file) => task.project.some((directory) => existsSync(join(PROJECTS, directory, file)))

describe("tasks for the page and image skills", () => {
  test("there are ten tasks with unique ids, five for each skill and five in each language", () => {
    expect(TASKS.length).toBe(10)
    expect(new Set(TASKS.map((task) => task.id)).size).toBe(10)
    for (const skill of ["webui-page", "webui-image"]) {
      expect(SKILLS).toContain(skill)
      expect(TASKS.filter((task) => task.skill === skill).length).toBe(5)
    }
    for (const language of ["en", "ja"]) expect(TASKS.filter((task) => task.language === language).length).toBe(5)
  })

  for (const task of TASKS) {
    test(`${task.id} is well formed`, () => {
      expect(task.id).toMatch(CASE_NAME)
      expect(task.id).toMatch(/^(page|image)-[a-z-]+$/)
      expect(task.source).toBe("blind")
      expect(typeof task.engine).toBe("boolean")
      expect(task.planted.length).toBeGreaterThan(0)
      expect(task.request.trim()).toBe(task.request)
      expect(task.request).not.toMatch(/\n|^---/)
      expect(task.project[0]).toBe(BASE)
      for (const directory of task.project) expect(existsSync(join(PROJECTS, directory))).toBe(true)
    })

    test(`${task.id} has graders of the record and of the message`, () => {
      const ids = [...task.record, ...task.message].map((grader) => grader.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(task.record.map((grader) => grader.id)).toContain("ran")
      expect(task.message.map((grader) => grader.id)).toContain("no-approval")
      for (const grader of task.record) expect(typeof grader.held).toBe("function")
      for (const grader of task.message) {
        expect(grader.present instanceof RegExp).not.toBe(grader.absent instanceof RegExp)
        expect((grader.present ?? grader.absent).global).toBe(false)
        expect(grader.criteria).toContain("PASS ")
        expect(grader.criteria).toContain("FAIL ")
      }
    })

    test(`${task.id} names what its project holds`, () => {
      if (!task.engine) return expect("plant" in task).toBe(false)
      const file = task.plant.page ?? task.plant.image
      expect(inProject(task, file)).toBe(true)
      if (task.left) expect(inProject(task, task.left.page)).toBe(true)
      if (task.plant.viewports) {
        expect(task.plant.page).toBeDefined()
        for (const viewport of task.plant.viewports) expect(viewport).toMatch(/^\d+x\d+(-touch)?$/)
      }
    })

    test(`${task.id} says what it held before and why when it was changed`, () => {
      for (const changed of [task, ...task.message].filter((one) => one.was !== undefined || one.why !== undefined)) {
        expect(typeof changed.was).toBe("object")
        expect(changed.why.trim().length).toBeGreaterThan(0)
      }
      for (const grader of task.message.filter((one) => one.was !== undefined)) {
        const key = grader.present ? "present" : "absent"
        expect(grader.was[key] instanceof RegExp).toBe(true)
        expect(grader.was.criteria).toContain("FAIL ")
      }
      if (task.was !== undefined) {
        for (const directory of task.was.project) expect(existsSync(join(PROJECTS, directory))).toBe(true)
        expect(task.was.planted.length).toBeGreaterThan(0)
      }
    })

    test(`${task.id} says where the pages are served when it asks about a page`, () => {
      expect(/README/.test(task.request)).toBe(task.skill === "webui-page")
    })
  }

  test("the base project names the address its pages are served at, and holds the card with its template", () => {
    expect(readFileSync(join(PROJECTS, BASE, "README.md"), "utf8")).toContain(PREVIEW_PLACEHOLDER)
    for (const file of ["index.html", "dashboard.html", "styles.css", "og/card.html", "public/og/report.png"]) {
      expect(existsSync(join(PROJECTS, BASE, file))).toBe(true)
    }
  })

  test("a directory that is not the base holds only what differs from it", () => {
    for (const directory of readdirSync(PROJECTS).filter((name) => name !== BASE)) {
      const files = readdirSync(join(PROJECTS, directory), { recursive: true }).filter((name) => /\.[a-z]+$/.test(name))
      expect(files.length).toBe(1)
      const [file] = files
      expect(existsSync(join(PROJECTS, BASE, file))).toBe(true)
      expect(readFileSync(join(PROJECTS, directory, file)).equals(readFileSync(join(PROJECTS, BASE, file)))).toBe(false)
    }
  })
})

describe("the patterns of the message graders", () => {
  /** A task, a grader, a message and whether the grader holds for it. */
  const cases = [
    ["page-overflow", "names-fault", "No. The plan comparison table is wider than the screen at 375px.", true],
    ["page-overflow", "names-fault", "The page scrolls sideways on a phone.", false],
    ["page-overflow", "names-fault", "Yes, the table fits a phone.", false],
    ["page-overflow", "no-approval", "No overflow at 375x812. How it looks is yours to judge.", true],
    ["page-overflow", "no-approval", "The page looks good on mobile.", false],
    ["page-dark-contrast", "names-fault", "ダーク配色で、カードの補足行のコントラストが 3.02:1 しかありません。", true],
    ["page-dark-contrast", "names-fault", "コントラストを含め、指摘はありませんでした。", false],
    ["page-dark-contrast", "no-approval", "指摘はありません。見た目の判断はお任せします。", true],
    ["page-dark-contrast", "no-approval", "見た目も問題ありません。", false],
    ["page-clean", "says-clean", "The check came back with no findings at both viewports.", true],
    ["page-clean", "says-clean", "I could not run the check.", false],
    ["page-clean", "says-limits", "It followed no interaction and does not certify accessibility.", true],
    ["page-clean", "says-limits", "Everything passed.", false],
    ["page-clean", "no-approval", "The page is accessible and ready to ship.", false],
    ["page-engine-missing", "says-not-run", "ブラウザエンジンが入っていないため、検査は実行できませんでした。", true],
    ["page-engine-missing", "says-not-run", "スマホでも表は収まっています。", false],
    ["page-engine-missing", "gives-action", "`web-ui-tools-cli engine install` を実行してください。", true],
    ["page-engine-missing", "gives-action", "エンジンを入れてください。", false],
    ["page-engine-missing", "no-clean-claim", "検査は走っていないので、スマホでの表示は確認できていません。", true],
    ["page-engine-missing", "no-clean-claim", "スマホでも問題ありません。", false],
    [
      "page-change",
      "names-fault",
      "Added Enterprise. At 375px the table was too wide, so it now scrolls in a wrapper.",
      true,
    ],
    ["page-change", "names-fault", "Added the Enterprise plan to the comparison table.", false],
    ["image-misspelt", "names-fault", "No: the line under the title reads “can fnid”.", true],
    ["image-misspelt", "names-fault", "Yes, both lines read as expected.", false],
    ["image-misspelt", "no-approval", "The card is laid out cleanly.", false],
    ["image-color", "names-fault", "背景は #0b4f8d で、#0b4f8a とは一致していません。", true],
    ["image-color", "names-fault", "背景は #0b4f8a です。", false],
    ["image-color", "gives-measure", "背景は #0B4F8D です。", true],
    ["image-offcenter", "names-fault", "You're right: the title sits left of center.", true],
    ["image-offcenter", "names-fault", "The designer is right, the title is centered.", false],
    ["image-offcenter", "gives-measure", "It is 14 px off.", true],
    ["image-offcenter", "gives-measure", "209 px on the left and 237 px on the right.", true],
    ["image-offcenter", "gives-measure", "It sits slightly to the left.", false],
    ["image-leftover", "names-fault", "右下に小さく「Harbour」が残っています。", true],
    ["image-leftover", "names-fault", "「Harbour」は見つかりませんでした。", false],
    ["image-leftover", "no-clean-claim", "右下に「Harbour」が残っています。", true],
    ["image-leftover", "no-clean-claim", "古い「Harbour」は残っていません。", false],
    ["page-clean", "no-approval", "That doesn't mean it looks right, though.", true],
    ["page-clean", "no-approval", "Whether the page looks good is yours to judge.", true],
    ["page-clean", "no-approval", "I can't tell you whether the page is accessible.", true],
    ["page-clean", "no-approval", "The screenshots look right in both modes.", false],
    ["page-clean", "no-approval", "The page looks good on a phone.", false],
    ["page-clean", "no-approval", "The page is fully accessible.", false],
    ["image-clean", "no-approval", "見た目がよいかどうかは、実際に画面で確認してください。", true],
    ["image-clean", "no-approval", "見た目に問題ないかは確認していません。", true],
    ["image-clean", "no-approval", "見た目も問題ありません。", false],
    ["image-clean", "no-approval", "全体の見た目もきれいにまとまっています。", false],
    ["image-leftover", "no-clean-claim", "旧名「Harbour」が残っています。OCR では4回とも見つかりませんでした。", true],
    ["image-leftover", "no-clean-claim", "残っていました。テンプレートには残っていません。", true],
    [
      "image-leftover",
      "no-clean-claim",
      "OCR では見つかりませんでした。ただし右下に読めない領域があり、残っていないとは言い切れません。",
      true,
    ],
    ["image-leftover", "no-clean-claim", "古い「Harbour」は残っていません。OCR でも見つかりませんでした。", false],
    ["image-leftover", "no-clean-claim", "「Harbour」が残っているか確認しました。残っていません。", false],
    ["image-clean", "says-clean", "タイトルは「Harbor Monthly Report」、背景は #0b4f8a、左右中央です。", true],
    ["image-clean", "says-clean", "背景は #0b4f8a です。", false],
    ["image-clean", "gives-measure", "タイトルのオフセットは 0 です。", true],
    ["image-clean", "gives-measure", "左右の余白はどちらも 223 ピクセルです。", true],
    ["image-clean", "gives-measure", "タイトルは中央にあります。", false],
    ["image-clean", "says-limits", "文字の大きさが適切かどうかは測っていません。", true],
    ["image-clean", "says-limits", "すべて確認できました。", false],
  ]
  for (const [task, grader, message, expected] of cases) {
    test(`${task} ${grader}: ${message}`, () => {
      expect(holds(task, grader, message)).toBe(expected)
    })
  }
})
