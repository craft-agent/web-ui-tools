import { checkPages } from "./measure-check.mjs"
import { SCHEME } from "./measure-load.mjs"
import { answerOf, compareAnswers, differingChecks } from "./measure-repeat-answers.mjs"
import { groupByViewports, sentOf, viewportsOf } from "./measure-repeat-pages.mjs"

/** How many pages one call of the check holds at most. */
const CALL_PAGES = 10

/** The key of a load in a map: its page's name and its viewport. */
const loadKey = (page, viewport) => `${page.name} ${viewport}`

/** The answer of each load of the entries `checkPages` gave for a group, as a `Map` from the load's key to its answer. */
function answersOf(group, entries) {
  const answers = new Map()
  for (const page of group.pages) {
    for (const viewport of group.viewports)
      answers.set(
        loadKey(page, viewport),
        answerOf(entries.get(page.name), { page: page.name, viewport, scheme: SCHEME }),
      )
  }
  return answers
}

/**
 * Checks every page `passes` times over, the pages of one set of viewports in calls of ten and `jobs` calls at once,
 * the passes one after another. `call(pages, viewports)` makes one call of the check. Then each load that differs in
 * some check is checked `passes` more times alone: one page and one viewport to a call, one call at a time. Gives a
 * record for each load, `{ kind, page, viewport, answers, comparison, alone }`, where `alone` is null for a load that
 * did not differ and else `{ answers, comparison }`. `progress(text)` tells how far the run is.
 */
export async function runChecks({ pages, call, passes, jobs, progress }) {
  const groups = groupByViewports(pages)
  const answers = new Map()
  for (let pass = 1; pass <= passes; pass += 1) {
    for (const group of groups) {
      const sent = group.pages.map(sentOf)
      const onBatch = (done, all) => progress(`checks, pass ${pass} of ${passes}: ${done} of ${all} pages`)
      const entries = await checkPages(sent, (batch) => call(batch, group.viewports), {
        size: CALL_PAGES,
        jobs,
        onBatch,
      })
      for (const [key, answer] of answersOf(group, entries)) answers.set(key, [...(answers.get(key) ?? []), answer])
    }
  }
  const records = pages.flatMap((page) =>
    viewportsOf(page.kind).map((viewport) => {
      const found = answers.get(loadKey(page, viewport)) ?? []
      return {
        kind: page.kind,
        page: page.page,
        name: page.name,
        viewport,
        answers: found,
        comparison: compareAnswers(found),
        alone: null,
      }
    }),
  )
  const differing = records.filter((record) => differingChecks(record.comparison).length > 0)
  const pageOf = new Map(pages.map((page) => [page.name, page]))
  let done = 0
  for (const record of differing) {
    const page = pageOf.get(record.name)
    const again = []
    for (let pass = 1; pass <= passes; pass += 1) {
      const entries = await checkPages([sentOf(page)], (batch) => call(batch, [record.viewport]), { size: 1, jobs: 1 })
      again.push(answerOf(entries.get(page.name), { page: page.name, viewport: record.viewport, scheme: SCHEME }))
    }
    record.alone = { answers: again, comparison: compareAnswers(again) }
    done += 1
    progress(`checks alone: ${done} of ${differing.length} loads`)
  }
  return records
}
