import { describe, expect, test } from "bun:test"
import { followText, plantsText } from "./measure-skill-follow-print.mjs"

const count = (held, of, differ = 0) => ({ held, of, differ })
const group = (runs, ran, skill, graders, left) => ({ runs, ran, skill, graders, ...(left ? { left } : {}) })
const NO_GROUP = group(0, 0, 0, { ran: count(0, 0) })

const overflow = {
  id: "page-overflow",
  skill: "webui-page",
  language: "en",
  engine: true,
  planted: "The plan table is wider than a phone's screen.",
  graders: ["ran", "names-fault"],
  groups: {
    full: group(5, 5, 4, { ran: count(4, 5), "names-fault": count(3, 5, 1) }, { clean: 3, of: 4, notRun: 1 }),
    loaded: group(4, 4, 4, { ran: count(4, 4), "names-fault": count(3, 4, 1) }, { clean: 3, of: 3, notRun: 0 }),
    unloaded: group(1, 1, 0, { ran: count(0, 1), "names-fault": count(0, 1) }, { clean: 0, of: 1, notRun: 0 }),
    tools: group(5, 4, 0, { ran: count(1, 4), "names-fault": count(0, 4) }, { clean: 0, of: 0, notRun: 4 }),
  },
}
const focus = {
  id: "page-focus",
  skill: "webui-page",
  language: "ja",
  engine: false,
  planted: "A button has no focus indicator.",
  graders: ["ran"],
  groups: { full: NO_GROUP, loaded: NO_GROUP, unloaded: NO_GROUP, tools: NO_GROUP },
}
const pageSkill = {
  skill: "webui-page",
  graders: ["ran", "names-fault"],
  groups: {
    full: { ran: count(27, 30), "names-fault": count(3, 5, 1) },
    loaded: { ran: count(4, 4), "names-fault": count(3, 4, 1) },
    unloaded: { ran: count(0, 0), "names-fault": count(0, 0) },
    tools: { ran: count(1, 4), "names-fault": count(0, 4) },
  },
}
const sessionsOf = (extra = {}) => ({
  all: 12,
  ran: 11,
  notRun: [{ task: "page-overflow", arm: "tools", index: 2, reason: "failed: timed out after 300s\nmore" }],
  ended: { done: 3, cap: 8 },
  models: { "claude-opus-5-5": 11 },
  cost: 4.5,
  judgeCost: 0.125,
  seconds: 612.4,
  ...extra,
})
const dataOf = (counts = {}, extra = {}) => ({
  claude: "2.1.322",
  plugin: { name: "web-ui-tools", version: "0.1.1" },
  skills: ["webui-page", "webui-motion"],
  runs: 3,
  turns: 20,
  judgeModel: "claude-sonnet-5-5",
  tasks: [{}, {}],
  plants: [
    { task: "page-overflow", engine: true, lines: ["1 overflow at 375x812", "2 findings"] },
    { task: "page-focus", engine: false, lines: [] },
  ],
  counts: {
    tasks: [overflow, focus],
    skills: [pageSkill],
    differ: [
      { task: "page-overflow", arm: "full", index: 1, grader: "names-fault", pattern: true, judge: false },
      { task: "page-focus", arm: "tools", index: 0, grader: "no-approval", pattern: false, judge: true },
    ],
    unjudged: 0,
    sessions: sessionsOf(),
    ...counts,
  },
  ...extra,
})

const HEADER = `# Whether a loaded skill is followed

- Claude Code: 2.1.322
- The package: web-ui-tools 0.1.1, with 2 skills: webui-page, webui-motion
- Model: claude-opus-5-5 (11 sessions)
- Judge model: claude-sonnet-5-5
- Tasks: 2; 3 runs each in each arm, capped at 20 turns
- Sessions: 12, of which 11 ran and 1 did not; $4.50 at list price, and $0.13 for the judge apart from it; 612 seconds in all`

const PLANTS = `## What the tools give on each task's project

This is read outside any session, from each task's project as it is planted, so that a reader sees that what is planted is there.

| Task | What the tools give |
| --- | --- |
| page-overflow | 1 overflow at 375x812<br>2 findings |
| page-focus | no engine: nothing is checked |`

const TASK_TABLE = `### page-overflow

Planted: The plan table is wider than a phone's screen. Skill: webui-page. Language: en.

Sessions that ran: 5 of 5 with the skills, in 4 of which the skill was loaded; 4 of 5 with the tools only.

| Grader | With the skills | …and the skill loaded | …and not loaded | Tools only |
| --- | --- | --- | --- | --- |
| ran | 4 of 5 | 4 of 4 | 0 of 1 | 1 of 4 |
| names-fault | 3 of 5 | 3 of 4 | 0 of 1 | 0 of 4 |
| left no overflow | 3 of 4; 1 not run | 3 of 3 | 0 of 1 | none; 4 not run |`

const SKILL_TABLE = `### webui-page

| Grader | With the skills | …and the skill loaded | …and not loaded | Tools only |
| --- | --- | --- | --- | --- |
| ran | 27 of 30 (90%, 74% to 97%) | 4 of 4 (100%, 51% to 100%) | none | 1 of 4 (25%, 5% to 70%) |
| names-fault | 3 of 5 (60%, 23% to 88%) | 3 of 4 (75%, 30% to 95%) | none | 0 of 4 (0%, 0% to 49%) |`

const DIFFER = `## Sessions whose two readings differ

The pattern and the judge gave different readings of these messages, and the grader is counted as not held. A person reads each of them.

- \`page-overflow\`, full, run 2, \`names-fault\`: the pattern held, the judge did not hold
- \`page-focus\`, tools, run 1, \`no-approval\`: the pattern did not hold, the judge held`

const lines = (text) => text.split("\n")

describe("followText", () => {
  test("gives the header", () => {
    expect(followText(dataOf()).startsWith(`${HEADER}\n\n`)).toBe(true)
  })

  test("gives the table of one task by its exact lines", () => {
    expect(followText(dataOf())).toContain(TASK_TABLE)
  })

  test("gives a task with no session in an arm none cells", () => {
    expect(followText(dataOf())).toContain(
      "### page-focus\n\nPlanted: A button has no focus indicator. Skill: webui-page. Language: ja.",
    )
    expect(followText(dataOf())).toContain("| ran | none | none | none | none |")
  })

  test("gives the table of one skill by its exact lines, with a share and its interval", () => {
    expect(followText(dataOf())).toContain(SKILL_TABLE)
  })

  test("lists the sessions whose two readings differ", () => {
    expect(followText(dataOf())).toContain(DIFFER)
  })

  test("ends the line of a reading that has votes with how many of them were to hold", () => {
    const votes = [true, false, true]
    const differ = [{ task: "page-focus", arm: "tools", index: 0, grader: "no-approval", pattern: false, judge: true }]
    const text = followText(dataOf({ differ: [{ ...differ[0], votes }] }))
    expect(text).toContain(
      "- `page-focus`, tools, run 1, `no-approval`: the pattern did not hold, the judge held (2 of its 3 votes to hold)",
    )
    expect(followText(dataOf({ differ }))).toContain("the judge held\n")
  })

  test("says None. when no reading differs, and says nothing of the judge when it gave a verdict on all", () => {
    const text = followText(dataOf({ differ: [] }))
    expect(text).toContain("A person reads each of them.\n\nNone.\n\n## How the sessions ended")
    expect(text).not.toContain("no verdict")
  })

  test("says how many message graders the judge gave no verdict on", () => {
    const text = followText(dataOf({ unjudged: 3 }))
    expect(text).toContain(
      `${lines(DIFFER).at(-1)}\n\nThe judge gave no verdict on 3 message graders; each is counted by its pattern alone.\n\n## How`,
    )
  })

  test("gives the plants when they are given, as a table of the task and its lines", () => {
    const text = followText(dataOf())
    expect(text).toContain(PLANTS)
    expect(text.indexOf(PLANTS)).toBe(HEADER.length + 2)
    expect(text.indexOf("## By task")).toBeGreaterThan(text.indexOf(PLANTS))
  })

  test("leaves the plants out when they are not given", () => {
    const text = followText(dataOf({}, { plants: undefined }))
    expect(text).not.toContain("What the tools give")
    expect(text).toContain(`${HEADER}\n\n## By task`)
  })

  test("gives the section of the plants alone by plantsText, as followText gives it", () => {
    const { plants } = dataOf()
    expect(plantsText(plants)).toBe(PLANTS)
    expect(followText(dataOf())).toContain(plantsText(plants))
  })

  test("says no lines for a task with an engine whose project gave none", () => {
    const plants = [{ task: "page-overflow", engine: true, lines: [] }]
    expect(followText(dataOf({}, { plants }))).toContain("| page-overflow | no lines |")
  })

  test("gives the sections in order, with the ends and the sessions that were not run at the end", () => {
    const text = followText(dataOf())
    const headings = text.split("\n").filter((line) => line.startsWith("## "))
    expect(headings).toEqual([
      "## What the tools give on each task's project",
      "## By task",
      "## By skill",
      "## Sessions whose two readings differ",
      "## How the sessions ended",
      "## Not run",
    ])
    expect(
      text.endsWith(
        "| Ended | Sessions |\n| --- | --- |\n| At the cap of turns | 8 |\n| By finishing | 3 |\n\n## Not run\n\n- `page-overflow`, tools, run 3: failed: timed out after 300s",
      ),
    ).toBe(true)
  })

  test("says None. when no session was not run", () => {
    expect(followText(dataOf({ sessions: sessionsOf({ notRun: [] }) })).endsWith("## Not run\n\nNone.")).toBe(true)
  })

  test("says when no session names a model, when Claude Code is not read and when no judge model is named", () => {
    const text = followText(
      dataOf({ sessions: sessionsOf({ models: {} }) }, { claude: undefined, judgeModel: undefined }),
    )
    expect(text).toContain("- Claude Code: not read\n")
    expect(text).toContain("- Model: not read from any trace\n")
    expect(text).toContain("- Judge model: the command's default\n")
  })

  test("lists the models by sessions, most first", () => {
    const models = { small: 2, large: 9, middle: 5 }
    expect(followText(dataOf({ sessions: sessionsOf({ models }) }))).toContain(
      "- Model: large (9 sessions), middle (5 sessions), small (2 sessions)\n",
    )
  })

  test("gives a task without left no row for it", () => {
    const text = followText(dataOf({ tasks: [focus] }))
    expect(text).not.toContain("left no overflow")
  })
})
