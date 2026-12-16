import { describe, expect, test } from "bun:test"
import { Buffer } from "node:buffer"
import {
  CAUSE_NAMES,
  CONTAINER_TAGS,
  PLACES,
  addIn,
  causeHtml,
  changeCause,
  queryOf,
  scriptOf,
} from "./measure-overflow-causes.mjs"

/** The elements of the top level of a piece of markup, by a plain reading of its tags. */
function rootElements(html) {
  const VOID = new Set(["img", "br", "hr", "input"])
  const roots = []
  let depth = 0
  for (const [, closing, name] of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g)) {
    if (closing) depth -= 1
    else {
      if (depth === 0) roots.push(name)
      if (!VOID.has(name)) depth += 1
    }
  }
  return { roots, depth }
}

/** Runs the text of `addIn` as the browser does, with the given `document` and `window` and the `spec` as its argument. */
const callAddIn = (spec, document, window) =>
  new Function("document", "window", `(${addIn.toString()})(${JSON.stringify(spec)})`)(document, window)

const html = (body) => Buffer.from(body)
const urlOf = (query) => new URL(`/page.html${query}`, "http://localhost")

describe("causeHtml", () => {
  test.each(CAUSE_NAMES)("%s is one root element with its styles inline and no id, class or data attribute", (name) => {
    const markup = causeHtml(name)
    expect(rootElements(markup)).toEqual({ roots: [expect.any(String)], depth: 0 })
    expect(markup).not.toMatch(/\s(id|class)\s*=/i)
    expect(markup).not.toMatch(/\sdata-/i)
    expect(markup).not.toContain("<script")
  })

  test("is the markup the ten kinds are described by", () => {
    expect(CAUSE_NAMES).toHaveLength(10)
    const root = (name) => rootElements(causeHtml(name)).roots[0]
    expect(CAUSE_NAMES.map(root)).toEqual(["div", "p", "p", "img", "table", "pre", "div", "div", "div", "div"])
    expect(causeHtml("block")).toContain("width:800px")
    expect(causeHtml("word").replace(/<[^>]*>/g, "")).toMatch(/^[a-z]{130}$/)
    expect(causeHtml("nowrap")).toContain("white-space:nowrap")
    expect(causeHtml("nowrap").replace(/<[^>]*>/g, "")).toHaveLength(179)
    expect(causeHtml("image")).toMatch(/width="800" height="60" alt=""/)
    expect(causeHtml("image")).toContain('src="data:image/svg+xml,')
    expect(causeHtml("table").match(/<td style="min-width:110px">/g)).toHaveLength(8)
    expect(causeHtml("pre").replace(/<[^>]*>/g, "")).toMatch(/^[0-9]{140}$/)
    expect(causeHtml("margin")).toContain("margin-right:-500px")
    expect(causeHtml("absolute")).toContain("position:absolute;left:100%;width:400px;height:40px")
    expect(causeHtml("translate")).toContain("transform:translateX(600px)")
    expect(causeHtml("row").match(/flex:0 0 180px;height:40px/g)).toHaveLength(5)
    expect(causeHtml("row")).toContain("display:flex;flex-wrap:nowrap")
  })

  test("gives nothing for a name that is no cause, not even one an object has", () => {
    expect(causeHtml("nosuch")).toBeUndefined()
    expect(causeHtml("constructor")).toBeUndefined()
    expect(causeHtml(null)).toBeUndefined()
  })
})

describe("addIn and scriptOf", () => {
  test("the function names the same containers as CONTAINER_TAGS, and holds no less-than sign", () => {
    expect(addIn.toString()).toContain(`"${CONTAINER_TAGS}"`)
    expect(addIn.toString()).not.toContain("<")
  })

  test("the script calls the function with the cause, the place and the markup, and escapes every less-than sign", () => {
    const script = scriptOf({ cause: "block", at: "top", html: causeHtml("block") })
    expect(script.startsWith("<script>(")).toBe(true)
    expect(script.endsWith("</script>")).toBe(true)
    const inner = script.slice("<script>".length, -"</script>".length)
    expect(inner).not.toContain("<")
    const json = inner.slice(inner.lastIndexOf(")(") + 2, -1)
    expect(JSON.parse(json)).toEqual({ cause: "block", at: "top", html: causeHtml("block") })
  })

  test("a markup that holds a closing script tag or a comment cannot end the script early", () => {
    const markup = "<p>a</script><!-- b</p>"
    const script = scriptOf({ cause: "x", at: "top", html: markup })
    expect(script.indexOf("</script")).toBe(script.length - "</script>".length)
    expect(script).not.toContain("<!--")
  })

  test("the function runs: it puts the element first in the body, or last in the deepest container, and sets what it did", () => {
    const run = (at, tree) => {
      const calls = []
      const element = { tag: "added" }
      const own = { remove: () => calls.push("removed") }
      const body = {
        firstChild: "first",
        insertBefore: (child, before) => calls.push(["before", child, before]),
        querySelectorAll: () => tree.map((one) => one.node),
      }
      const globals = {
        document: {
          body,
          currentScript: own,
          createElement: () => ({
            set innerHTML(value) {
              calls.push(["html", value])
            },
            content: { firstElementChild: element },
          }),
        },
        window: {},
      }
      for (const one of tree) {
        one.node.parentNode = one.parent ?? null
        one.node.appendChild = (child) => calls.push(["append", one.name, child])
      }
      callAddIn({ cause: "block", at, html: "<b>" }, globals.document, globals.window)
      return { calls, window: globals.window, element }
    }
    const top = run("top", [])
    expect(top.calls).toEqual([["html", "<b>"], ["before", top.element, "first"], "removed"])
    expect(top.window.measureAdded).toEqual({ cause: "block", at: "top", placed: true, element: top.element })

    const rendered = (name, extra) => ({
      name,
      node: { getClientRects: () => [1], offsetWidth: 5, offsetHeight: 5, ...extra },
    })
    const shallow = rendered("shallow")
    const deep = rendered("deep")
    const same = rendered("same")
    deep.parent = { parentNode: { parentNode: null } }
    same.parent = { parentNode: { parentNode: null } }
    const hidden = rendered("hidden", { offsetHeight: 0 })
    hidden.parent = { parentNode: { parentNode: { parentNode: null } } }
    const placedDeep = run("deep", [shallow, deep, hidden, same])
    expect(placedDeep.calls).toEqual([["html", "<b>"], ["append", "deep", placedDeep.element], "removed"])
    expect(placedDeep.window.measureAdded.placed).toBe(true)
  })

  test("with no container that is rendered, deep is not placed and the element is null", () => {
    const window = {}
    const document = {
      body: { querySelectorAll: () => [] },
      currentScript: null,
      createElement: () => ({ set innerHTML(_value) {}, content: { firstElementChild: {} } }),
    }
    callAddIn({ cause: "word", at: "deep", html: "<p>" }, document, window)
    expect(window.measureAdded).toEqual({ cause: "word", at: "deep", placed: false, element: null })
  })
})

describe("changeCause", () => {
  const page = html("<p>page</p>")
  const type = "text/html; charset=utf-8"

  test("appends one script to an HTML page asked for with a cause and a place, keeping the bytes before it", () => {
    for (const at of PLACES) {
      const changed = changeCause(urlOf(queryOf({ cause: "word", at })), type, page)
      const text = changed.toString()
      expect(text.startsWith("<p>page</p><script>")).toBe(true)
      expect(text.match(/<script>/g)).toHaveLength(1)
      expect(text).toContain(`"at":"${at}"`)
    }
  })

  test("sends a page asked for with neither, or a file that is not HTML, as it is", () => {
    expect(changeCause(urlOf(""), type, page)).toBe(page)
    expect(changeCause(urlOf("?other=1"), type, page)).toBe(page)
    const css = html("p{}")
    expect(changeCause(urlOf("?cause=word&at=top"), "text/css; charset=utf-8", css)).toBe(css)
  })

  test.each([
    ["an unknown cause", "?cause=nosuch&at=top"],
    ["an unknown place", "?cause=word&at=middle"],
    ["a cause without a place", "?cause=word"],
    ["a place without a cause", "?at=top"],
    ["a cause that an object has", "?cause=constructor&at=top"],
  ])("gives nothing for %s", (_what, query) => {
    expect(changeCause(urlOf(query), type, page)).toBeUndefined()
  })

  test("keeps a page's bytes as they are, whatever their encoding", () => {
    const bytes = Buffer.from([0xe9, 0x3c, 0x70, 0x3e])
    const changed = changeCause(urlOf(queryOf({ cause: "block", at: "top" })), type, bytes)
    expect(changed.subarray(0, 4)).toEqual(bytes)
  })
})

describe("queryOf", () => {
  test("asks for a cause at a place", () => {
    expect(queryOf({ cause: "word", at: "deep" })).toBe("?cause=word&at=deep")
  })
})
