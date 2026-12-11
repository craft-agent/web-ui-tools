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
/** The numbers the skill writes out in words, by their value. */
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
/** The constants of the check that the skill gives as defaults, each with the phrases its value is stated in. */
const DEFAULTS = {
  HOLD_MS: (ms) => [seconds(ms)],
  TAIL_MS: (ms) => [seconds(ms)],
  TAKES: (number) => [`${NUMBER_WORDS[number]} takes`],
  SHARE_TOLERANCE: (share) => [percent(share)],
  RATE_TOLERANCE: (share) => [percent(share)],
  QUIET_MS: (ms) => [seconds(ms)],
  SETTLE_POLL_MS: (ms) => [milliseconds(ms)],
  STILL_MS: (ms) => [milliseconds(ms)],
  SETTLE_LIMIT_MS: (ms) => [seconds(ms)],
  REACH: ({ from, to }) => [percent(from), percent(to)],
  TOUCH_ID: (id) => [`\`id\` ${id}`],
  SWIPE_STEPS: (steps) => [`${NUMBER_WORDS[steps]} \`touchMove\``],
  SWIPE_MS: (ms) => [milliseconds(ms / valueOf("SWIPE_STEPS"))],
}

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

/** A duration in milliseconds as the skill writes seconds: 1000 as "1 s", 300 as "0.3 s". */
function seconds(ms) {
  return `${ms / 1000} s`
}

/** A duration in milliseconds as the skill writes it: 400 as "400 ms". */
function milliseconds(ms) {
  return `${ms} ms`
}

/** A share as the skill writes a percentage: 0.75 as "75 %", 0.001 as "0.1 %". */
function percent(share) {
  return `${Number((share * 100).toFixed(4))} %`
}

/** The value of a constant of the check, read from its source: a number, or the numbers of an object by name. */
function valueOf(name) {
  const text = sources.match(new RegExp(`^(?:export )?const ${name} = (.+)$`, "m"))?.[1]
  if (text === undefined) throw new Error(`${name} is no constant of the check`)
  const number = (digits) => Number(digits.replace(/_/g, ""))
  if (!text.startsWith("{")) return number(text)
  return Object.fromEntries([...text.matchAll(/(\w+): ([\d._]+)/g)].map(([, key, digits]) => [key, number(digits)]))
}

/** Whether a text states a phrase as a number is stated: not as the end of a longer number or the start of a word. */
function states(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`(?<![\\d.])${escaped}(?!\\w)`).test(text)
}

const sources = readdirSync(join(ROOT, "scripts"))
  .filter((name) => SCRIPTS.test(name))
  .map((name) => readFileSync(join(ROOT, "scripts", name), "utf8"))
  .join("\n")
const skill = Object.keys(FILES).map(read).join("\n")
const named = callsOf(skill)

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

describe("the defaults of the capture skill", () => {
  test.each(Object.entries(DEFAULTS))("state the value %s has in the check", (name, phrasesOf) => {
    const missing = phrasesOf(valueOf(name)).filter((phrase) => !states(unwrapped(skill), phrase))
    expect(missing.map((phrase) => `${name}: the skill does not say "${phrase}"`)).toEqual([])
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
