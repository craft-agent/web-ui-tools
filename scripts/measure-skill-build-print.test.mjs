import { describe, expect, test } from "bun:test"
import {
  batchText,
  factsText,
  heldBackText,
  judgeText,
  pairsText,
  reportText,
  startsText,
} from "./measure-skill-build-print.mjs"

/** A session that ran, in an arm, with what the batch counts. */
const ran = (task, arm, index, more = {}) => ({
  task,
  arm,
  index,
  model: "m",
  cost: 0.5,
  seconds: 10,
  ran: true,
  ended: "done",
  skill: arm === "full",
  build: `${task}/${arm}-${index + 1}`,
  changed: ["styles.css"],
  ...more,
})

/** What a batch of two tasks, two runs and both arms holds, with one session that did not run. */
const DATA = {
  claude: "2.1.0",
  plugin: { name: "web-ui-tools", version: "1.2.3" },
  skills: ["webui-design-craft", "webui-motion"],
  runs: 2,
  turns: 60,
  tasks: [{ id: "direction-studio" }, { id: "motion-stagger" }],
  sessions: [
    ran("direction-studio", "full", 0),
    ran("direction-studio", "full", 1, { ended: "cap", changed: [] }),
    ran("direction-studio", "tools", 0),
    ran("direction-studio", "tools", 1, { noBuild: "no_workspace", build: undefined }),
    ran("motion-stagger", "full", 0, { skill: false }),
    { task: "motion-stagger", arm: "full", index: 1, ran: false, reason: "failed: timed out\nmore", cost: 0.25 },
  ],
}

describe("batchText", () => {
  const text = batchText(DATA)

  test("opens with the title and a header that counts the sessions, their cost and seconds", () => {
    expect(text.startsWith("# What sessions leave")).toBe(true)
    expect(text).toContain("- Claude Code: 2.1.0")
    expect(text).toContain("- The package: web-ui-tools 1.2.3, with 2 skills: webui-design-craft, webui-motion")
    expect(text).toContain("- Model: m (5 sessions)")
    expect(text).toContain("- Tasks: 2; 2 runs each in each arm, capped at 60 turns")
    expect(text).toContain("- Sessions: 6, of which 5 ran and 1 did not; $2.75 at list price; 50 seconds in all")
  })

  test("gives a row for each task and arm, with none for an arm that has no session", () => {
    expect(text).toContain("| direction-studio | full | 2 of 2 | 1 of 2 | 2 of 2 | 2 of 2 | 1 of 2 |")
    expect(text).toContain("| direction-studio | tools | 2 of 2 | 0 of 2 | none to load | 1 of 2 | 0 of 1 |")
    expect(text).toContain("| motion-stagger | full | 1 of 2 | 0 of 1 | 0 of 1 | 1 of 1 | 0 of 1 |")
    expect(text).toContain("| motion-stagger | tools | none | none | none to load | none | none |")
  })

  test("lists the sessions that did not run, with the first line of why", () => {
    expect(text).toContain("## Not run\n\n- `motion-stagger`, full, run 2: failed: timed out")
    expect(text).not.toContain("more")
  })

  test("says None. when every session ran, and has no final line break", () => {
    const all = batchText({ ...DATA, sessions: DATA.sessions.slice(0, 2) })
    expect(all.endsWith("## Not run\n\nNone.")).toBe(true)
  })
})

/** What a check finds when it finds nothing, over four loads. */
const CLEAN = { loads: 4, findings: { overflow: 0, accessibility: 0, focus: 0, errors: 0, requests: 0, images: 0 } }
/** The counts of a mode in which nothing moved. */
const STILL = { watched: 27, changed: 0, travelled: 0, hidden: 0, movers: [] }

/** The tasks of the report: a direction, a motion and a redesign. */
const TASKS = [
  { id: "direction-studio", kind: "direction", start: "A plain page." },
  { id: "motion-stagger", kind: "motion", start: "A designed page with no motion.", probe: { within: "#courses" } },
  { id: "redesign-landing", kind: "redesign", start: "A page a model made." },
]

/** The sessions of the report: both arms and two runs of the direction task, one run of the others, one not run. */
const SESSIONS = [
  ran("direction-studio", "full", 0, { turns: 5, cost: 0.5, changed: ["styles.css", "notes.md"] }),
  ran("direction-studio", "full", 1, { turns: 6, cost: 0.75 }),
  ran("direction-studio", "tools", 0, { turns: 4, cost: 0.25 }),
  ran("direction-studio", "tools", 1, { ended: "cap", turns: 60, cost: 2 }),
  ran("motion-stagger", "full", 0, { turns: 9, cost: 1, skill: false }),
  ran("motion-stagger", "tools", 0, { turns: 3, cost: 0.125 }),
  ran("redesign-landing", "full", 0),
  ran("redesign-landing", "tools", 0),
  { task: "redesign-landing", arm: "full", index: 1, ran: false, reason: "failed: timed out\nmore" },
]

/** The ids of the key: for each task its start, and for each build its arm and run. */
const KEY = {
  ids: {
    s1: { task: "direction-studio", start: true },
    d1: { task: "direction-studio", arm: "full", index: 0 },
    d2: { task: "direction-studio", arm: "tools", index: 0 },
    d3: { task: "direction-studio", arm: "tools", index: 1 },
    d4: { task: "direction-studio", arm: "full", index: 1 },
    s2: { task: "motion-stagger", start: true },
    m1: { task: "motion-stagger", arm: "full", index: 0 },
    m2: { task: "motion-stagger", arm: "tools", index: 0 },
    s3: { task: "redesign-landing", start: true },
    r1: { task: "redesign-landing", arm: "tools", index: 0 },
    r2: { task: "redesign-landing", arm: "full", index: 0 },
  },
  left: [{ task: "redesign-landing", index: 1, why: "full did not run" }],
}

/** The pairs of the report: the first has the skills as `a`, the second as `b`; the last is chosen by nobody. */
const BLIND = {
  pairs: [
    { id: "p01", task: "direction-studio", kind: "direction", start: "s1", a: "d1", b: "d2" },
    { id: "p02", task: "direction-studio", kind: "direction", start: "s1", a: "d3", b: "d4" },
    { id: "p03", task: "motion-stagger", kind: "motion", start: "s2", a: "m1", b: "m2" },
    { id: "p04", task: "redesign-landing", kind: "redesign", start: "s3", a: "r1", b: "r2" },
  ],
}

/** What the person chose: the skills, the tools, no difference, and nothing for the last pair. */
const CHOICES = {
  p01: { choice: "a", note: "clay" },
  p02: { choice: "a", note: "" },
  p03: { choice: "none", note: "same" },
}

/** What the judge read: both readings agree with the person on p01, one on p02, only one of p03 has an answer. */
const JUDGE = {
  p01: [
    { order: "ab", basis: "pictures", ran: true, choice: "a" },
    { order: "ba", basis: "pictures", ran: true, choice: "a" },
  ],
  p02: [
    { order: "ab", basis: "pictures", ran: true, choice: "b" },
    { order: "ba", basis: "pictures", ran: true, choice: "a" },
  ],
  p03: [
    { order: "ab", basis: "files", ran: true, choice: "none" },
    { order: "ba", basis: "files", ran: false },
  ],
  p04: [{ order: "ab", basis: "pictures", ran: true, choice: null }],
}

/** What the facts file holds: some pages with findings, a motion probe with a mode that did not run, and gaps. */
const FACTS = {
  starts: {
    "direction-studio": { check: { ...CLEAN, findings: { ...CLEAN.findings, accessibility: 2, images: 1 } } },
    "motion-stagger": {
      check: CLEAN,
      motion: { motion: STILL, reduced: STILL, plain: { notRun: "no element matches #courses" } },
    },
  },
  builds: {
    "direction-studio/full-1": { check: { notRun: "load_failed at 1440x900, light" } },
    "direction-studio/tools-1": { check: CLEAN },
    "motion-stagger/full-1": {
      check: CLEAN,
      motion: { motion: { ...STILL, travelled: 6, hidden: 2, movers: ["li.card"] }, reduced: STILL, plain: STILL },
    },
    "motion-stagger/tools-1": { check: CLEAN, motion: { notRun: "the browser did not open" } },
  },
}

/** What the report is given. */
const REPORT = {
  claude: "2.1.0",
  plugin: { name: "web-ui-tools", version: "1.2.3" },
  skills: ["webui-design-craft", "webui-motion"],
  runs: 2,
  turns: 60,
  tasks: TASKS,
  sessions: SESSIONS,
  blind: BLIND,
  key: KEY,
  facts: FACTS,
  choices: CHOICES,
  judge: JUDGE,
}

describe("startsText", () => {
  const text = startsText([
    { task: TASKS[0], check: { ...CLEAN, findings: { ...CLEAN.findings, accessibility: 4 } } },
    {
      task: TASKS[1],
      check: { notRun: "engine_missing" },
      motion: {
        motion: { watched: 17, changed: 14, travelled: 2, hidden: 4, movers: ["li.card", "div#a"] },
        reduced: STILL,
        plain: { notRun: "no control to press in #questions" },
      },
    },
    { task: TASKS[2], check: CLEAN, motion: { notRun: "the browser did not open" } },
  ])

  test("gives each task its id, its start and the findings of its check over its loads", () => {
    expect(text).toContain("## direction-studio\n\nA plain page.\n\n- Page check: accessibility 4 (over 4 loads)")
    expect(text).toContain("## redesign-landing\n\nA page a model made.\n\n- Page check: none (over 4 loads)")
  })

  test("says what did not run, with its reason", () => {
    expect(text).toContain("- Page check: not run: engine_missing\n")
    expect(text).toContain("- Motion probe, scripts off: not run: no control to press in #questions")
    expect(text).toContain("- Motion probe: not run: the browser did not open")
  })

  test("gives the counts of each mode, and the movers where something travelled", () => {
    expect(text).toContain(
      "- Motion probe, with motion: watched 17, changed 14, travelled 2, hidden 4; movers: li.card, div#a",
    )
    expect(text).toContain("- Motion probe, reduced motion: watched 27, changed 0, travelled 0, hidden 0\n")
  })
})

describe("factsText", () => {
  const text = factsText({ tasks: TASKS, sessions: SESSIONS.slice(0, 6), facts: FACTS })

  test("gives a table for each task that has a session, with a row for the start and one for each build", () => {
    expect(text).toContain(
      [
        "## direction-studio",
        "",
        "| Page | Check findings |",
        "| --- | --- |",
        "| start | accessibility 2, images 1 |",
        "| full, run 1 | not run: load_failed at 1440x900, light |",
        "| full, run 2 | no facts |",
        "| tools, run 1 | none |",
        "| tools, run 2 | no facts |",
      ].join("\n"),
    )
    expect(text).not.toContain("redesign-landing")
  })

  test("gives a motion task one column for each mode", () => {
    expect(text).toContain(
      [
        "| Page | Check findings | With motion | Reduced motion | Scripts off |",
        "| --- | --- | --- | --- | --- |",
        "| start | none | travelled 0, hidden 0 of 27 | travelled 0, hidden 0 of 27 | " +
          "not run: no element matches #courses |",
        "| full, run 1 | none | travelled 6, hidden 2 of 27 | travelled 0, hidden 0 of 27 | " +
          "travelled 0, hidden 0 of 27 |",
        `| tools, run 1 | none${" | not run: the browser did not open".repeat(3)} |`,
      ].join("\n"),
    )
  })

  test("says no facts for a page with none, also when the file holds none at all", () => {
    expect(factsText({ tasks: TASKS, sessions: SESSIONS.slice(0, 1), facts: {} })).toContain(
      "| start | no facts |\n| full, run 1 | no facts |",
    )
  })
})

describe("pairsText and heldBackText", () => {
  test("count the pairs and name each pair that was left out", () => {
    expect(pairsText({ blind: BLIND, key: KEY })).toBe(
      "4 pairs drawn, 1 left out.\n- `redesign-landing`, run 2: full did not run",
    )
  })

  test("say how many pairs have no choice and that the report is held back", () => {
    expect(heldBackText(1, 4)).toBe(
      "1 of 4 pairs have no choice yet. The report names the arms, so it is held back until every pair has one; " +
        "--early gives it now.",
    )
  })
})

describe("judgeText", () => {
  const readings = [
    { ran: true, choice: "a" },
    { ran: true, choice: "none" },
    { ran: true, choice: null },
    { ran: false, reason: "failed: timed out" },
    { ran: false, reason: "start: the page answered 404" },
  ]

  test("counts the readings with an answer, with none and not run, with the cost and the seconds", () => {
    const text = judgeText({ readings, left: [], cost: 1.234, seconds: 41.6 })
    expect(text).toContain("- Readings: 5; 2 with an answer, 1 with no answer, 2 not run")
    expect(text).toContain("- Sessions: $1.23 at list price; 42 seconds in all")
    expect(text.endsWith("## Cases left out\n\nNone.")).toBe(true)
  })

  test("lists the cases left out with why, and names no arm", () => {
    const text = judgeText({
      readings,
      left: [{ id: "p03-ab", why: "start: the page answered 404" }],
      cost: 0,
      seconds: 0,
    })
    expect(text).toContain("## Cases left out\n\n- `p03-ab`: start: the page answered 404")
    expect(text).not.toMatch(/with the skills|tools only/)
  })
})

describe("reportText", () => {
  const text = reportText(REPORT)

  test("opens with its title and the header of the batch, and says nothing of better or worse", () => {
    expect(text.startsWith("# What a person chose between pages built with the skills and without them\n\n")).toBe(true)
    expect(text).toContain("- Claude Code: 2.1.0")
    expect(text).toContain("- Sessions: 9, of which 8 ran and 1 did not;")
    expect(text).not.toMatch(/better|worse|won|passed|failed to/i)
  })

  test("counts what the person chose, resolved through the key, by kind and for all", () => {
    expect(text).toContain(
      [
        "## What the person chose",
        "",
        "| Kind | Pairs | With the skills | Tools only | No difference | No choice yet |",
        "| --- | --- | --- | --- | --- | --- |",
        "| direction | 2 | 1 | 1 | 0 | 0 |",
        "| redesign | 1 | 0 | 0 | 0 | 1 |",
        "| motion | 1 | 0 | 0 | 1 | 0 |",
        "| all | 4 | 1 | 1 | 1 | 1 |",
      ].join("\n"),
    )
  })

  test("counts what the judge chose, with the sentence against the person and the note", () => {
    expect(text).toContain(
      [
        "## What the judge chose",
        "",
        "| Kind | Readings | With the skills | Tools only | None | No answer |",
        "| --- | --- | --- | --- | --- | --- |",
        "| direction | 4 | 3 | 1 | 0 | 0 |",
        "| redesign | 1 | 0 | 0 | 0 | 1 |",
        "| motion | 2 | 0 | 0 | 1 | 1 |",
        "| all | 7 | 3 | 1 | 1 | 2 |",
        "",
        "Of the 2 pairs that have the person's choice and two readings with an answer, both readings are the " +
          "person's choice in 1, one is in 1 and none is in 0.",
        "",
        "The judge saw pictures of the pages for `direction` and `redesign` and the files for `motion`, " +
          "and it decides nothing.",
      ].join("\n"),
    )
  })

  test("gives each task its start, its pairs with both readings and its results with the facts", () => {
    expect(text).toContain(
      "### direction-studio\n\nA plain page.\n\n| Pair | Run | Person | Note | Judge, a first | Judge, b first |",
    )
    expect(text).toContain("| p01 | 1 | with the skills | clay | with the skills | with the skills |")
    expect(text).toContain("| p02 | 2 | tools only |  | with the skills | tools only |")
    expect(text).toContain("| p03 | 1 | no difference | same | none | no answer |")
    expect(text).toContain("| p04 | 1 | no choice yet |  | no answer | no reading |")
    expect(text).toContain("| Page | Skill loaded | Ended | Turns | Cost | Files changed | Check findings |")
    expect(text).toContain("| start |  |  |  |  |  | accessibility 2, images 1 |")
    expect(text).toContain("| full, run 1 | yes | finished | 5 | $0.50 | 2 | not run: load_failed at 1440x900, light |")
    expect(text).toContain("| tools, run 2 | none to load | at the cap of turns | 60 | $2.00 | 1 | no facts |")
    expect(text).toContain("| full, run 1 | no | finished | 9 | $1.00 | 1 | none | travelled 6, hidden 2 of 27 |")
  })

  test("lists the pairs left out and the sessions that did not run, after the tasks", () => {
    expect(text).toContain("## Pairs left out\n\n- `redesign-landing`, run 2: full did not run")
    expect(text.endsWith("## Sessions that did not run\n\n- `redesign-landing`, full, run 2: failed: timed out")).toBe(
      true,
    )
    expect(text.indexOf("## By task")).toBeLessThan(text.indexOf("## Pairs left out"))
  })

  test("keeps its sections in order", () => {
    const at = ["## What the person chose", "## What the judge chose", "## By task", "## Pairs left out"].map(
      (heading) => text.indexOf(heading),
    )
    expect(at).toEqual([...at].sort((one, other) => one - other))
    expect(at.every((place) => place > 0)).toBe(true)
  })

  test("leaves out the judge's section and columns without readings, and says no facts without a facts file", () => {
    const bare = reportText({ ...REPORT, facts: undefined, judge: undefined })
    expect(bare).not.toContain("## What the judge chose")
    expect(bare).not.toContain("Judge, a first")
    expect(bare).toContain("| Pair | Run | Person | Note |")
    expect(bare).toContain("| start |  |  |  |  |  | no facts |")
    expect(bare).toContain("| full, run 1 | yes | finished | 5 | $0.50 | 2 | no facts |")
  })

  test("leaves out the sections of what there is none of", () => {
    const whole = reportText({ ...REPORT, key: { ...KEY, left: [] }, sessions: SESSIONS.slice(0, 8) })
    expect(whole).not.toContain("## Pairs left out")
    expect(whole).not.toContain("## Sessions that did not run")
  })

  test("says 1 pair that has, not 1 pairs that have, in the sentence of the judge", () => {
    const one = reportText({ ...REPORT, judge: { p01: JUDGE.p01 } })
    expect(one).toContain("Of the 1 pair that has the person's choice")
  })

  test("counts a pair with no choice as none made, and the judge only where it has readings", () => {
    const open = reportText({ ...REPORT, choices: undefined, judge: undefined })
    expect(open).toContain("| all | 4 | 0 | 0 | 0 | 4 |")
    expect(open).toContain("| p01 | 1 | no choice yet |  |")
  })
})
