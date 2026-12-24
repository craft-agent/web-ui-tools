import { describe, expect, test } from "bun:test"
import { LATER, NEXT, answers, asks, emitAll, fails, navigation, urlsOf, watched } from "./navigation.testing"

const RESET = "net::ERR_EMPTY_RESPONSE"
const ABORTED = "net::ERR_ABORTED"

/** Whether the promise has settled by now; both sides are one `then` deep, so a settled one wins. */
function settled(promise: Promise<unknown>): Promise<boolean> {
  return Promise.race([promise.then(() => true), Promise.resolve().then(() => false)])
}

describe("a wait for a failed navigation", () => {
  test.each([
    ["", NEXT],
    [", one outside the rule", "https://elsewhere.example/"],
  ])("settles when the last navigation listed fails%s", async (_where, url) => {
    const { page, watch } = await watched()
    const request = navigation(url, { error: RESET })
    page.emit(asks(request))
    const wait = watch.onceFailed()
    expect(await settled(wait)).toBe(false)
    page.emit(fails(request))
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is settled at once when it already has", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: RESET })
    emitAll(page, [asks(request), fails(request)])
    expect(await settled(watch.onceFailed())).toBe(true)
  })

  test("is not settled by an abort", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: ABORTED })
    page.emit(asks(request))
    const wait = watch.onceFailed()
    page.emit(fails(request))
    expect(await settled(wait)).toBe(false)
  })

  test("is settled only once a later navigation listed after the failed one is taken back", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT, { error: RESET })
    const second = navigation(LATER, { error: ABORTED })
    emitAll(page, [asks(first), asks(second)])
    const wait = watch.onceFailed()
    page.emit(fails(first))
    expect(await settled(wait)).toBe(false)
    expect(await settled(watch.onceFailed())).toBe(false)
    page.emit(fails(second))
    expect(urlsOf(watch)).toEqual([NEXT])
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is settled for every one waiting", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: RESET })
    page.emit(asks(request))
    const waits = [watch.onceFailed(), watch.onceFailed()]
    page.emit(fails(request))
    expect(await Promise.all(waits.map(settled))).toEqual([true, true])
  })
})

describe("the failed request of a navigation", () => {
  test("is the entry its failure made among the failed requests", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: RESET })
    emitAll(page, [asks(request), fails(request)])
    expect(watch.failedRequests).toHaveLength(1)
    expect(watch.failedRequestOf(watch.navigations[0]!)).toBe(watch.failedRequests[0])
  })

  test.each<[string, string, string]>([
    ["did not fail", NEXT, ABORTED],
    ["went outside the rule", "https://elsewhere.example/", RESET],
  ])("is none when the navigation %s", async (_why, url, error) => {
    const { page, watch } = await watched()
    const request = navigation(url, { error })
    emitAll(page, [asks(request), answers(request)])
    const [listed] = watch.navigations
    page.emit(fails(request))
    expect(watch.failedRequestOf(listed!)).toBeUndefined()
    expect(watch.failedRequests).toEqual([])
  })
})

describe("the answer of a navigation that was redirected", () => {
  test("is none until the redirect's request is answered", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER, { from: first })
    emitAll(page, [asks(first), answers(first, 302)])
    expect(watch.navigations[0]!.answer).toEqual({ url: NEXT, status: 302 })
    page.emit(asks(second))
    expect(watch.navigations[0]!.answer).toBeUndefined()
    page.emit(answers(second))
    expect(watch.navigations[0]!.answer).toEqual({ url: LATER, status: 200 })
  })
})
