/** How many elements one walk visits, including those in open shadow trees. */
const MAX_ELEMENTS = 20_000
/** How many segments a selector uses within each tree. */
const MAX_SEGMENTS = 5
/** How much of a selector or opening tag a script gives. */
export const MAX_ELEMENT_TEXT = 300

/** The page's tree in order, with the shadow tree after the host's own children. */
export const WALK = `function walk(root, visit) {
  const next = []
  const rootShadow = root?.shadowRoot?.firstElementChild
  if (rootShadow) next.push(rootShadow)
  if (root?.firstElementChild) next.push(root.firstElementChild)
  for (let seen = 0; next.length > 0 && seen < ${MAX_ELEMENTS};) {
    const element = next.pop()
    seen += 1
    if (element.nextElementSibling) next.push(element.nextElementSibling)
    if (visit(element) === false) continue
    const shadow = element.shadowRoot?.firstElementChild
    if (shadow) next.push(shadow)
    if (element.firstElementChild) next.push(element.firstElementChild)
  }
}`

/** A selector within each tree, from the outermost host to the element itself. */
export const SELECTOR_OF = `function selectorOf(element) {
  const trees = []
  for (let node = element; node;) {
    const root = node.getRootNode()
    const parts = []
    for (let current = node; current && parts.length < ${MAX_SEGMENTS}; current = current.parentElement) {
      if (current.id) {
        const selector = "#" + CSS.escape(current.id)
        const matches = root.querySelectorAll(selector)
        if (matches.length === 1 && matches[0] === current) {
          parts.push(selector)
          break
        }
      }
      const tag = current.localName.toLowerCase()
      let position = 0
      let sameTag = 0
      for (const sibling of current.parentNode?.children ?? []) {
        if (sibling.localName !== current.localName || sibling.namespaceURI !== current.namespaceURI) continue
        sameTag += 1
        if (sibling === current) position = sameTag
        if (sameTag > 1 && position > 0) break
      }
      parts.push(CSS.escape(tag) + (sameTag > 1 ? ":nth-of-type(" + position + ")" : ""))
      if (tag === "body" || tag === "html") break
    }
    trees.push(parts.reverse().join(" > "))
    node = root instanceof ShadowRoot ? root.host : null
  }
  return trees.reverse().join(" >>> ").slice(0, ${MAX_ELEMENT_TEXT})
}`

/** Only the opening markup of an element, without serializing its children. */
export const TAG_OF = `function tagOf(element) {
  const markup = element.cloneNode(false).outerHTML.slice(0, ${MAX_ELEMENT_TEXT})
  let quoted = false
  for (let index = 0; index < markup.length; index += 1) {
    if (markup[index] === '"') quoted = !quoted
    if (!quoted && markup[index] === ">") return markup.slice(0, index + 1)
  }
  return markup
}`
