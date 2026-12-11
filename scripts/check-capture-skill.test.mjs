import { describe, expect, test } from "bun:test"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { ARGUMENTS } from "./check-capture-video.mjs"
import { ROOT } from "./check-shared.mjs"

/** The folder of the capture skill. */
const SKILL = join(ROOT, "skills", "webui-live-page-capture")
/** The reference that gives the commands for a file. */
const ENCODING = "references/encoding.md"
/** The files of the skill, with what each must hold of lines that begin with the marker. */
const FILES = { "SKILL.md": 1, "references/mechanisms.md": 10, [ENCODING]: 2 }
/** The marker of what one build of a program did. */
const MARKER = "**Measured**"
/** What follows the marker: the program with its version and the systems in parentheses, then a colon. */
const MARKED = /^\*\*Measured\*\* \(([^()]+)\): \S/
/** A program with its version, as the parentheses of a marker name it. */
const BUILD = /\b(Chromium|Chrome|ffmpeg) \d+/
/** The systems the parentheses of a marker may end with. */
const SYSTEMS = /, (macOS|Linux|macOS and Linux)$/
/** A call or an event of the DevTools protocol, as a file names it between backticks. */
const CALL = /`((?:Browser|Emulation|HeadlessExperimental|Input|IO|Network|Page|Runtime|Target)\.[a-z][A-Za-z]+)`/g
/** The scripts of the check, whose sources say which calls it makes. */
const SCRIPTS = /^check-capture(-[a-z]+)?\.mjs$/
/**
 * The calls the skill names that the check does not make: each was measured in a probe, and the skill says what it
 * did there. A call the check comes to make leaves this list.
 */
const MEASURED_NOT_RUN = [
  "Emulation.setVirtualTimePolicy",
  "HeadlessExperimental.beginFrame",
  "Page.startScreenRecording",
]
/** The call the skill names as one no recording makes: it places the page. */
const NEVER_MADE = ["Input.synthesizeScrollGesture"]

/** The text of a file of the skill. */
function read(file) {
  return readFileSync(join(SKILL, file), "utf8")
}

/** A text with every run of white space as one space, so that a wrapped line reads as one. */
function unwrapped(text) {
  return text.replace(/\s+/g, " ")
}

/** A text with the line ends a shell command escapes taken out, so that its arguments stand in one line. */
function joined(text) {
  return text.replace(/\s*\\\n\s*/g, " ")
}

/** The blocks of a Markdown file that begin with the marker, each as one line: list items and paragraphs. */
function marked(text) {
  const blocks = text.split(/\n(?=\s*- )|\n\s*\n/).map((block) => unwrapped(block).trim().replace(/^- /, ""))
  return blocks.filter((block) => block.includes(MARKER))
}

/** The calls of the protocol a text names. */
function callsOf(text) {
  return [...new Set([...text.matchAll(CALL)].map((match) => match[1]))]
}

const sources = readdirSync(join(ROOT, "scripts"))
  .filter((name) => SCRIPTS.test(name))
  .map((name) => readFileSync(join(ROOT, "scripts", name), "utf8"))
  .join("\n")
const named = callsOf(Object.keys(FILES).map(read).join("\n"))

describe("what one build did, in the capture skill", () => {
  test.each(Object.entries(FILES))("is marked in one form in %s, at least %d times", (file, fewest) => {
    // The example of the form in SKILL.md stands in a fenced block, which is a block like any other here.
    const blocks = marked(read(file).replace(/```[a-z]*\n|```/g, ""))
    expect(blocks.length).toBeGreaterThanOrEqual(fewest)
    for (const block of blocks) {
      expect(block).toMatch(MARKED)
      const [, inside] = block.match(MARKED)
      expect(inside).toMatch(BUILD)
      expect(inside).toMatch(SYSTEMS)
    }
  })

  test("is explained where the skill begins", () => {
    expect(unwrapped(read("SKILL.md"))).toContain("probe it again")
  })
})

describe("the commands the capture skill gives for a file", () => {
  test.each(Object.entries(ARGUMENTS))("hold the arguments the check runs: %s", (_, group) => {
    expect(joined(read(ENCODING))).toContain(group.join(" "))
  })
})

describe("the calls of the DevTools protocol the capture skill names", () => {
  test("are each one the check makes, one measured and not run, or the one never made", () => {
    const others = named.filter((call) => !sources.includes(call))
    expect(others.sort()).toEqual([...MEASURED_NOT_RUN, ...NEVER_MADE].sort())
  })

  test("include the calls a recording is made with", () => {
    for (const call of ["Page.startScreencast", "Page.screencastFrameAck", "Input.dispatchTouchEvent"])
      expect(named).toContain(call)
  })

  test("leave out of the check the call that places a page", () => {
    for (const call of NEVER_MADE) expect(sources).not.toContain(call)
  })
})
