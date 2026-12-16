import { END_CAP, END_DONE } from "./measure-skill-eval.mjs"

/** The kind of a request a skill is for. */
export const FOR = "for"
/** The kind of a request that only resembles what a skill is for. */
export const NEAR = "near"
/** The value of `needs` of a near miss that needs no skill. */
export const NEEDS_NONE = "none"
/** The key under which a session that loaded no skill of the package is counted. */
export const NOTHING = "nothing"
/** The key of the sessions that loaded no skill of the package, among the turns of the first load. */
export const NO_TURN = "none"
/** The languages the requests are written in. */
const LANGUAGES = ["en", "ja"]
/** The sources a request comes from. */
export const SOURCES = ["description", "blind", "person"]
/** The ways a session that ran ended. */
const ENDS = [END_DONE, END_CAP]

/** One more under a key of a plain object. */
function add(counts, key, by = 1) {
  counts[key] = (counts[key] ?? 0) + by
}

/** A sum of a list of numbers. */
const sum = (values) => values.reduce((total, value) => total + value, 0)

/** The entry of one request: its fields and what its sessions loaded. */
function requestEntry(request, sessions, skills) {
  const ran = sessions.filter((session) => session.ran)
  const count = (test) => ran.filter(test).length
  const loadedSkill = (name) => (session) => session.loaded.includes(name)
  const loaded = count(loadedSkill(request.skill))
  const entry = {
    ...request,
    runs: sessions.length,
    ran: ran.length,
    loaded,
    needed:
      request.kind === NEAR && request.needs !== NEEDS_NONE && request.needs !== undefined
        ? count(loadedSkill(request.needs))
        : undefined,
    any: count((session) => skills.some((name) => session.loaded.includes(name))),
  }
  if (ran.length === 0) entry.wrong = undefined
  else if (request.kind === FOR) entry.wrong = (ran.length - loaded) * 2 > ran.length
  else entry.wrong = loaded * 2 > ran.length
  if (request.kind === FOR) {
    entry.instead = {}
    for (const session of ran.filter((one) => !one.loaded.includes(request.skill))) {
      const among = skills.filter((name) => session.loaded.includes(name))
      if (among.length === 0) add(entry.instead, NOTHING)
      for (const name of among) add(entry.instead, name)
    }
  }
  return entry
}

/** The sums of `ran` and `loaded` of the entries. */
const ranAndLoaded = (entries) => ({ ran: sum(entries.map((e) => e.ran)), loaded: sum(entries.map((e) => e.loaded)) })

/** The entry of one skill: its requests of each kind, summed. */
function skillEntry(skill, entries) {
  const of = (kind) => entries.filter((entry) => entry.kind === kind && entry.skill === skill)
  const forEntries = of(FOR)
  const nearEntries = of(NEAR)
  const by = (field, values) =>
    Object.fromEntries(values.map((value) => [value, ranAndLoaded(forEntries.filter((e) => e[field] === value))]))
  const another = nearEntries.filter((entry) => entry.needs !== NEEDS_NONE)
  const none = nearEntries.filter((entry) => entry.needs === NEEDS_NONE)
  return {
    skill,
    for: {
      requests: forEntries.length,
      ...ranAndLoaded(forEntries),
      language: by("language", LANGUAGES),
      source: by("source", SOURCES),
    },
    near: {
      requests: nearEntries.length,
      ...ranAndLoaded(nearEntries),
      another: {
        requests: another.length,
        ran: sum(another.map((e) => e.ran)),
        needed: sum(another.map((e) => e.needed ?? 0)),
      },
      none: {
        requests: none.length,
        ran: sum(none.map((e) => e.ran)),
        quiet: sum(none.map((e) => e.ran - e.any)),
      },
    },
  }
}

/** The counts over all the sessions of a batch. */
function sessionsEntry(sessions) {
  const ran = sessions.filter((session) => session.ran)
  const entry = {
    all: sessions.length,
    ran: ran.length,
    notRun: sessions
      .filter((session) => !session.ran)
      .map((session) => ({ request: session.request, index: session.index, reason: session.reason })),
    ended: Object.fromEntries(ENDS.map((end) => [end, ran.filter((session) => session.ended === end).length])),
    firstTurn: {},
    others: {},
    models: {},
    cost: sum(sessions.map((session) => session.cost ?? 0)),
    seconds: sum(sessions.map((session) => session.seconds ?? 0)),
  }
  for (const session of ran) {
    add(entry.firstTurn, session.firstTurn === undefined ? NO_TURN : String(session.firstTurn))
    for (const name of session.others) add(entry.others, name)
  }
  for (const session of sessions) {
    if (session.model !== undefined) add(entry.models, session.model)
  }
  return entry
}

/**
 * What the sessions of a batch count to, as `{ requests, skills, sessions }`. `requests` are the fixture's requests,
 * `sessions` what `sessionOf` gave and `skills` the package's skills. Only the sessions of one of the requests are
 * counted, and a request with no session is left out. Each entry of `requests` is the request with the counts of its
 * sessions that ran (`runs`, `ran`, `loaded`, `needed`, `any`); `wrong`, which is true for a request a skill is for
 * that did not load it in most runs and for a near miss that did, and nothing when no session ran; and, for a request
 * a skill is for, `instead`, what was loaded in place. `skills` has one entry for each skill, with its requests of each
 * kind summed. `sessions` holds the totals: how many ran, how they ended, in which turn the first skill was loaded,
 * which other skills were loaded, by which models, and the cost and the seconds.
 */
export function countLoads(requests, sessions, skills) {
  const known = new Set(requests.map((request) => request.id))
  const own = sessions.filter((session) => known.has(session.request))
  const entries = requests
    .map((request) =>
      requestEntry(
        request,
        own.filter((session) => session.request === request.id),
        skills,
      ),
    )
    .filter((entry) => entry.runs > 0)
  return {
    requests: entries,
    skills: skills.map((skill) => skillEntry(skill, entries)),
    sessions: sessionsEntry(own),
  }
}
