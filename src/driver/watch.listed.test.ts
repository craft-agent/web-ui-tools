import { describe, expect, test } from "bun:test"
import { CHILD_FRAME } from "./library.testing"
import {
  LATER,
  NEXT,
  answers,
  arrives,
  asks,
  emitAll,
  ends,
  fails,
  loaded,
  moveTo,
  navigation,
  settled,
  urlsOf,
  watched,
} from "./navigation.testing"

const RESET = "net::ERR_EMPTY_RESPONSE"
const ABORTED = "net::ERR_ABORTED"

describe("a wait for a listed navigation", () => {
  test("settles once one is listed, and not before", async () => {
    const { page, watch } = await watched()
    const wait = watch.onceListed(0)
    expect(await settled(wait)).toBe(false)
    page.emit(asks(navigation(NEXT)))
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is not settled by one of those it is to pass over", async () => {
    const { page, watch } = await watched()
    const wait = watch.onceListed(1)
    page.emit(asks(navigation(NEXT)))
    expect(await settled(wait)).toBe(false)
    page.emit(asks(navigation(LATER)))
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[1]!)
  })

  test("is settled at once when one already is", async () => {
    const { page, watch } = await watched()
    page.emit(asks(navigation(NEXT)))
    expect(await settled(watch.onceListed(0))).toBe(true)
  })

  test("is not settled by a navigation of a child frame", async () => {
    const { page, watch } = await watched()
    const wait = watch.onceListed(0)
    page.emit(asks(navigation(NEXT, { frame: CHILD_FRAME })))
    expect(await settled(wait)).toBe(false)
  })

  test("gives the one listed also when the page then takes it back, and a later wait is pending again", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: ABORTED })
    const wait = watch.onceListed(0)
    page.emit(asks(request))
    const listed = watch.navigations[0]!
    page.emit(fails(request))
    expect(watch.navigations).toEqual([])
    expect(await wait).toBe(listed)
    expect(await settled(watch.onceListed(0))).toBe(false)
  })

  test("is settled for every one waiting", async () => {
    const { page, watch } = await watched()
    const waits = [watch.onceListed(0), watch.onceListed(0)]
    page.emit(asks(navigation(NEXT)))
    expect(await Promise.all(waits.map(settled))).toEqual([true, true])
  })
})

describe("a wait for no navigation to be listed", () => {
  test("is settled at once when none is", async () => {
    const { watch } = await watched()
    expect(await settled(watch.onceNoneListed(0))).toBe(true)
  })

  test("is not settled while one is listed, and settles once the page takes it back", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: ABORTED })
    page.emit(asks(request))
    const wait = watch.onceNoneListed(0)
    expect(await settled(wait)).toBe(false)
    page.emit(fails(request))
    expect(await settled(wait)).toBe(true)
  })

  test("does not count those it is to pass over", async () => {
    const { page, watch } = await watched()
    page.emit(asks(navigation(NEXT)))
    expect(await settled(watch.onceNoneListed(1))).toBe(true)
  })

  test("is not settled when one that has arrived is listed", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: ABORTED })
    emitAll(page, [asks(request), answers(request), arrives(NEXT)])
    const wait = watch.onceNoneListed(0)
    page.emit(fails(request))
    expect(await settled(wait)).toBe(false)
  })
})

describe("a wait for a navigation the page can no longer take back", () => {
  test("is not settled while it is on its way, and settles when its document arrives", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT)
    const wait = watch.onceArrived(0)
    page.emit(asks(request))
    expect(await settled(wait)).toBe(false)
    page.emit(answers(request))
    expect(await settled(wait)).toBe(false)
    page.emit(arrives(NEXT))
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("settles once its document has loaded, also when the browser told of no arrival", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT)
    const wait = watch.onceArrived(0)
    emitAll(page, [asks(request), ends(request)])
    expect(await settled(wait)).toBe(false)
    page.emit(loaded)
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test.each([
    ["with no answer", false],
    ["after its answer", true],
  ])("settles when its request fails for another reason than an abort, %s", async (_when, answered) => {
    const { page, watch } = await watched()
    const request = navigation(NEXT, { error: RESET })
    emitAll(page, [asks(request), ...(answered ? [answers(request)] : [])])
    const wait = watch.onceArrived(0)
    expect(await settled(wait)).toBe(false)
    page.emit(fails(request))
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is not settled by one the page takes back, and settles for the next one that arrives", async () => {
    const { page, watch } = await watched()
    const back = navigation(NEXT, { error: ABORTED })
    const stays = navigation(LATER)
    const wait = watch.onceArrived(0)
    emitAll(page, [asks(back), answers(back), fails(back)])
    expect(await settled(wait)).toBe(false)
    emitAll(page, [asks(stays), answers(stays), arrives(LATER)])
    expect(await settled(wait)).toBe(true)
    expect(urlsOf(watch)).toEqual([LATER])
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is settled at once when one has arrived already", async () => {
    const { page, watch } = await watched()
    const request = navigation(NEXT)
    emitAll(page, [asks(request), answers(request), arrives(NEXT)])
    expect(await settled(watch.onceArrived(0))).toBe(true)
  })

  test("settles for a document that came with no request", async () => {
    const { page, watch } = await watched()
    const wait = watch.onceArrived(0)
    await moveTo(page, "about:blank")
    page.emit(loaded)
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[0]!)
  })

  test("is not settled by the arrival of one of those it is to pass over", async () => {
    const { page, watch } = await watched()
    const first = navigation(NEXT)
    const second = navigation(LATER)
    const wait = watch.onceArrived(1)
    emitAll(page, [asks(first), answers(first), arrives(NEXT), asks(second)])
    expect(await settled(wait)).toBe(false)
    emitAll(page, [answers(second), arrives(LATER)])
    expect(await settled(wait)).toBe(true)
    expect(await wait).toBe(watch.navigations[1]!)
  })
})
