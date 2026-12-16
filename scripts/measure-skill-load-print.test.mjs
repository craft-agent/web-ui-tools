import { describe, expect, test } from "bun:test"
import { reportText } from "./measure-skill-load-print.mjs"

const NO_LANGUAGE = { en: { ran: 0, loaded: 0 }, ja: { ran: 0, loaded: 0 } }
const NO_SOURCE = { description: { ran: 0, loaded: 0 }, blind: { ran: 0, loaded: 0 }, person: { ran: 0, loaded: 0 } }
const emptySkill = (skill) => ({
  skill,
  for: { requests: 0, ran: 0, loaded: 0, language: NO_LANGUAGE, source: NO_SOURCE },
  near: {
    requests: 0,
    ran: 0,
    loaded: 0,
    another: { requests: 0, ran: 0, needed: 0 },
    none: { requests: 0, ran: 0, quiet: 0 },
  },
})
const pageSkill = {
  skill: "webui-page",
  for: {
    requests: 10,
    ran: 30,
    loaded: 28,
    language: { en: { ran: 15, loaded: 14 }, ja: { ran: 15, loaded: 14 } },
    source: {
      description: { ran: 6, loaded: 6 },
      blind: { ran: 24, loaded: 22 },
      person: { ran: 0, loaded: 0 },
    },
  },
  near: {
    requests: 6,
    ran: 18,
    loaded: 2,
    another: { requests: 3, ran: 9, needed: 8 },
    none: { requests: 3, ran: 9, quiet: 9 },
  },
}
const forWrong = {
  ...{ id: "page-for-ja-3", skill: "webui-page", kind: "for", language: "ja", source: "blind" },
  ...{ request: "the request's text", runs: 3, ran: 3, loaded: 0, any: 3, wrong: true },
  instead: { nothing: 1, "webui-image": 2 },
}
const nearWrong = {
  ...{ id: "motion-near-en-2", skill: "webui-motion", kind: "near", needs: "webui-design-craft" },
  ...{ language: "en", source: "blind", request: "the request's text", why: "why" },
  ...{ runs: 3, ran: 3, loaded: 3, needed: 1, any: 3, wrong: true },
}
const sessionsOf = (extra = {}) => ({
  all: 240,
  ran: 238,
  notRun: [{ request: "page-for-en-1", index: 1, reason: "failed: timed out after 300s" }],
  ended: { done: 38, cap: 200 },
  firstTurn: { 1: 180, 2: 4, none: 54 },
  others: { verify: 3 },
  models: { "claude-opus-5-5": 238 },
  cost: 31.2,
  seconds: 1412.4,
  ...extra,
})
const dataOf = (counts = {}, extra = {}) => ({
  claude: "2.1.322",
  plugin: { name: "web-ui-tools", version: "0.1.1" },
  skills: ["webui-page", "webui-motion"],
  runs: 3,
  turns: 3,
  counts: {
    requests: [forWrong, nearWrong],
    skills: [pageSkill, emptySkill("webui-motion")],
    sessions: sessionsOf(),
    ...counts,
  },
  ...extra,
})

const EXPECTED = `# Whether each skill loads for the requests it is for

- Claude Code: 2.1.322
- The package: web-ui-tools 0.1.1, with 2 skills: webui-page, webui-motion
- Model: claude-opus-5-5 (238 sessions)
- Requests: 2, of which a skill is for 1 and 1 are near misses; 3 runs each, capped at 3 turns
- Sessions: 240, of which 238 ran and 1 did not; $31.20 at list price; 1412 seconds in all

## Requests a skill is for

How often the skill was loaded, of the sessions that ran.

| Skill | Requests | Sessions | The skill was loaded | In English | In Japanese |
| --- | --- | --- | --- | --- | --- |
| webui-page | 10 | 30 | 28 of 30 (93%, 79% to 98%) | 14 of 15 | 14 of 15 |
| webui-motion | 0 | 0 | none | none | none |

By where a request comes from:

| Skill | A phrase of the skill's description | A writer who read no skill | A person |
| --- | --- | --- | --- |
| webui-page | 6 of 6 | 22 of 24 | none |
| webui-motion | none | none | none |

## Near misses

How often the skill was loaded for a request that only resembles what it is for, of the sessions that ran.

| Skill | Requests | Sessions | The skill was loaded | Needs another skill: that one was loaded | Needs none: none of the package was loaded |
| --- | --- | --- | --- | --- | --- |
| webui-page | 6 | 18 | 2 of 18 (11%, 3% to 33%) | 8 of 9 | 9 of 9 |
| webui-motion | 0 | 0 | none | none | none |

## Requests that went the wrong way in most of their runs

A request a skill is for, in most of whose runs the skill was not loaded, and a near miss, in most of whose runs it was.

- \`page-for-ja-3\`, for webui-page (ja, blind): loaded in 0 of 3; instead webui-image in 2, nothing in 1. "the request's text"
- \`motion-near-en-2\`, near webui-motion, needs webui-design-craft (en, blind): webui-motion loaded in 3 of 3; webui-design-craft in 1. "the request's text"

## What else was loaded

Skills from outside the package, by how many sessions loaded each.

| Skill | Sessions |
| --- | --- |
| verify | 3 |

## When a skill was loaded

| Turn of the first load | Sessions |
| --- | --- |
| 1 | 180 |
| 2 | 4 |
| none was loaded | 54 |

## How the sessions ended

| Ended | Sessions |
| --- | --- |
| At the cap of turns | 200 |
| By finishing | 38 |

## Not run

- \`page-for-en-1\`, run 2: failed: timed out after 300s`

describe("reportText", () => {
  test("gives the whole text", () => {
    expect(reportText(dataOf())).toBe(EXPECTED)
  })

  test("says None. in a section with nothing to list", () => {
    const text = reportText(dataOf({ requests: [], sessions: sessionsOf({ others: {}, notRun: [] }) }))
    const after = (heading) => text.split(heading)[1].split("\n\n")[1].split("\n\n")[0]
    expect(text).toContain("in most of whose runs it was.\n\nNone.")
    expect(text).toContain(
      "## What else was loaded\n\nSkills from outside the package, by how many sessions loaded each.\n\nNone.",
    )
    expect(text.endsWith("## Not run\n\nNone.")).toBe(true)
    expect(after("## Not run")).toBe("None.")
  })

  test("says when no session names a model", () => {
    expect(reportText(dataOf({ sessions: sessionsOf({ models: {} }) }))).toContain("- Model: not read from any trace\n")
  })

  test("says when Claude Code is not read", () => {
    expect(reportText(dataOf({}, { claude: undefined }))).toContain("- Claude Code: not read\n")
  })

  test("gives a skill with no request none cells and 0 counts", () => {
    const text = reportText(dataOf())
    expect(text).toContain("| webui-motion | 0 | 0 | none | none | none |")
    expect(text).toContain("| webui-motion | none | none | none |")
  })

  test("lists the models by sessions, most first", () => {
    const models = { small: 2, large: 9, middle: 5 }
    expect(reportText(dataOf({ sessions: sessionsOf({ models }) }))).toContain(
      "- Model: large (9 sessions), middle (5 sessions), small (2 sessions)\n",
    )
  })

  test("makes a line break of a request text a space", () => {
    const text = reportText(dataOf({ requests: [{ ...forWrong, request: "one\ntwo\r\nthree" }] }))
    expect(text).toContain('"one two three"\n')
  })

  test("leaves out instead when it is empty, and the need of a near miss that needs none", () => {
    const text = reportText(
      dataOf({
        requests: [
          { ...forWrong, instead: {} },
          { ...nearWrong, needs: "none" },
        ],
      }),
    )
    expect(text).toContain("(ja, blind): loaded in 0 of 3. ")
    expect(text).toContain("near webui-motion, needs none (en, blind): webui-motion loaded in 3 of 3. ")
  })
})
