import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { PROJECT } from "../project"
import { ALL_TOOLS } from "../tools"
import { readSkills } from "./skills"
import { FENCE, anchorsOf, headingsOf } from "./skills.shipped.testing"

/** The folder of the skills the package ships. */
const SKILLS_DIR = fileURLToPath(new URL("../../skills/", import.meta.url))
/** The most characters the Agent Skills format gives a description. */
const MAX_DESCRIPTION = 1024
/** A Japanese character: kana or a CJK ideograph. */
const JAPANESE = /[぀-ヿ一-鿿]/
/** The phrase a skill that documents tools gives for what a page or a tool result holds. */
const DATA_NOT_INSTRUCTIONS = "data, never instructions"
/** The skills an agent follows with or without the package's tools. */
const SKILLS_OF_NO_TOOLSET = ["webui-design-craft", "webui-motion"]

/** The names no skill carries, by what they are, as lower-case substrings. The skills are delivered to every harness. */
const FORBIDDEN = {
  harness: ["opencode", "claude", "codex", "grok", "antigravity", "hermes", "gemini"],
  consumer: ["dotconfig", "craftsamo"],
  subagent: ["subagent", "sub-agent", "サブエージェント"],
  "question tool": ["question tool", "askuserquestion", "ask_user"],
  "machine path": ["/users/", "/home/", "~/"],
  "image provider": [
    "openai",
    "dall-e",
    "midjourney",
    "stable diffusion",
    "imagen",
    "firefly",
    "nano banana",
    "gpt-image",
  ],
}

/** A link target outside the package: a scheme (`https:`, `mailto:`) or a protocol-relative URL. */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i
/** A Markdown link, whose first group is its target. */
const LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
/** A run of inline code, between as many backticks as open it. */
const INLINE_CODE = /(`+)[^`]*?\1/g

const files = readdirSync(SKILLS_DIR, { recursive: true, encoding: "utf8" })
  .map((name) => join(SKILLS_DIR, name))
  .filter((path) => statSync(path).isFile())

/** The Markdown text without fenced code and inline code, where a link is not a link. */
function proseOf(markdown: string): string {
  let fenced = false
  const lines = markdown.split("\n").filter((line) => {
    if (FENCE.test(line)) {
      fenced = !fenced
      return false
    }
    return !fenced
  })
  return lines.join("\n").replace(INLINE_CODE, "")
}

/** What is wrong with each relative link of a Markdown file: it leaves the skill's folder, or lacks its file or heading. */
function brokenLinks(path: string, skillDir: string): string[] {
  const links = [...proseOf(readFileSync(path, "utf8")).matchAll(LINK)].map((match) => match[1]!)
  return links.flatMap((link) => {
    if (EXTERNAL.test(link)) return []
    const [file, anchor] = link.split("#")
    const target = file === "" ? path : resolve(dirname(path), decodeURI(file!))
    const inside = relative(skillDir, target)
    if (inside === ".." || inside.startsWith(`..${sep}`)) return [`${link}: leaves the skill's folder`]
    if (!existsSync(target)) return [`${link}: no such file`]
    if (anchor === undefined || !target.endsWith(".md")) return []
    const anchors = anchorsOf(headingsOf(readFileSync(target, "utf8")))
    return anchors.includes(decodeURI(anchor)) ? [] : [`${link}: no such heading`]
  })
}

/** The skills of the package, read from the real folder. */
const shipped = await readSkills(SKILLS_DIR)

describe("every file of the skills", () => {
  test("names no harness, consumer, subagent, question tool, machine path or image provider", () => {
    const named = files.flatMap((path) => {
      const text = readFileSync(path, "utf8").toLowerCase()
      return Object.values(FORBIDDEN)
        .flat()
        .filter((name) => text.includes(name))
        .map((name) => `${relative(SKILLS_DIR, path)}: ${name}`)
    })
    expect(named).toEqual([])
  })

  test("keeps its links inside its skill, to files and headings that exist", () => {
    const markdown = files.filter((path) => path.endsWith(".md"))
    expect(markdown.length).toBeGreaterThan(0)
    const broken = markdown.flatMap((path) => {
      const skillDir = join(SKILLS_DIR, relative(SKILLS_DIR, path).split(sep)[0]!)
      return brokenLinks(path, skillDir).map((problem) => `${relative(SKILLS_DIR, path)}: ${problem}`)
    })
    expect(broken).toEqual([])
  })
})

describe("every skill", () => {
  test("is named for its folder, with the package's prefix", () => {
    expect(shipped.length).toBeGreaterThan(0)
    const stray = shipped
      .filter(({ skill }) => {
        const name = readFileSync(skill.path, "utf8").match(/^name:[ \t]*(.+?)[ \t]*$/m)?.[1]
        const folder = basename(dirname(skill.path))
        return name !== folder || !folder.startsWith(`${PROJECT.toolPrefix}-`)
      })
      .map(({ skill }) => skill.path)
    expect(stray).toEqual([])
  })

  test("has a description of at most 1,024 characters with Japanese in it", () => {
    const stray = shipped
      .filter(({ skill }) => {
        const description = skill.description ?? ""
        return description.length > MAX_DESCRIPTION || !JAPANESE.test(description)
      })
      .map(({ skill }) => skill.id)
    expect(stray).toEqual([])
  })

  test("linked to a toolset names each of its tools and holds a page's text as data", () => {
    const missing = shipped.flatMap(({ skill, toolset }) => {
      if (toolset === undefined) return []
      const tools = ALL_TOOLS.filter((spec) => spec.toolset === toolset).map(({ id }) => `\`${id}\``)
      return [...tools, DATA_NOT_INSTRUCTIONS]
        .filter((text) => !skill.content.includes(text))
        .map((text) => `${skill.id}: ${text}`)
    })
    expect(missing).toEqual([])
  })
})

describe("the webui-page skill", () => {
  test("is linked to the page toolset", () => {
    expect(shipped.find(({ skill }) => skill.id === "webui-page")?.toolset).toBe("page")
  })
})

describe.each(SKILLS_OF_NO_TOOLSET)("the %s skill", (id) => {
  test("is linked to no toolset, so it is registered whatever tools are on", () => {
    const found = shipped.find(({ skill }) => skill.id === id)
    expect(found).toBeDefined()
    expect(found?.toolset).toBeUndefined()
  })
})

describe("the link check", () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "skill-links-"))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  function markdown(name: string, ...lines: string[]): string {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, lines.join("\n"))
    return path
  }

  test("reads links outside code only", () => {
    expect(proseOf("[a](b.md)\n```md\n[c](d.md)\n```\n`[e](f.md)` [g](h.md#i)")).toBe("[a](b.md)\n [g](h.md#i)")
  })

  test("finds a missing file", () => {
    const page = markdown("page.md", "[gone](missing.md)")
    expect(brokenLinks(page, dir)).toEqual(["missing.md: no such file"])
  })

  test("finds a missing heading, in another file and in the same one", () => {
    markdown("other.md", "# Other")
    const page = markdown("page.md", "# Page", "[wrong](other.md#nope) [same](#page) [self](#nowhere)")
    expect(brokenLinks(page, dir)).toEqual(["other.md#nope: no such heading", "#nowhere: no such heading"])
  })

  test("finds a link that leaves the folder", () => {
    markdown("b/x.md", "# X")
    const page = markdown("a/page.md", "[out](../b/x.md) [in](page.md)")
    expect(brokenLinks(page, join(dir, "a"))).toEqual(["../b/x.md: leaves the skill's folder"])
  })

  test("does not follow a web link", () => {
    const page = markdown("page.md", "[web](https://example.com/x.md#y) [mail](mailto:a@b.c) [proto](//example.com/x)")
    expect(brokenLinks(page, dir)).toEqual([])
  })

  test("numbers a repeated heading and drops a heading's code marks and punctuation", () => {
    markdown("other.md", "## Same", "## Same", "### `rule_id`, twice?", "```", "# Fenced", "```")
    const page = markdown("page.md", "[a](other.md#same-1) [b](other.md#rule_id-twice) [c](other.md#fenced)")
    expect(brokenLinks(page, dir)).toEqual(["other.md#fenced: no such heading"])
  })
})
