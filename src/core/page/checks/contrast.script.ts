import { WALK } from "./scripts"

/** The id of the rule that checks text contrast. */
export const CONTRAST_RULE = "color-contrast"
/** How long, in milliseconds, all the transitions share to finish before the rules run. */
const SETTLE_MS = 2_000
/** How many animation frames pass first, so a transition started by a scroll has begun. */
const FIRST_FRAMES = 2
/** The properties whose transitions can change the contrast. */
const TRANSITIONED = ["opacity", "color", "background-color", "-webkit-text-fill-color"]

/**
 * Two helper functions for the rules' script.
 *
 * `settleTransitions` waits, without changing the page, for the transitions of those properties to finish on their
 * own, in the document and in open shadow trees. It checks again after a group finishes or is cancelled, since that
 * can start another. One deadline covers everything, paused transitions included, and no timer is left behind. It
 * returns the set of elements still in a transition at the deadline, which is empty if all finished.
 *
 * `withoutUnsettled` takes a list of the rules' results and that set. It removes the contrast rule's nodes that are
 * in or under one of those elements, through slots and shadow hosts. It needs each node's `element` and throws if
 * one is missing.
 */
export const CONTRAST_SCRIPT = `${WALK}
  const settleTransitions = async () => {
    const properties = new Set(${JSON.stringify(TRANSITIONED)})
    let over = false
    let timer
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => {
        over = true
        resolve()
      }, ${SETTLE_MS})
    })
    const until = (promise) => Promise.race([promise, expired])
    const frames = (count) =>
      new Promise((resolve) => {
        const next = (left) => (left === 0 || over ? resolve() : requestAnimationFrame(() => next(left - 1)))
        next(count)
      })
    const running = () => {
      const roots = [document]
      walk(document, (element) => {
        if (element.shadowRoot) roots.push(element.shadowRoot)
      })
      const found = new Set()
      for (const root of roots) {
        for (const animation of root.getAnimations()) {
          const playing = animation.playState === "running" || animation.playState === "paused"
          if (animation instanceof CSSTransition && playing && properties.has(animation.transitionProperty)) found.add(animation)
        }
      }
      return [...found]
    }
    try {
      await until(frames(${FIRST_FRAMES}))
      while (!over) {
        const group = running()
        if (group.length === 0) break
        await until(Promise.allSettled(group.map((animation) => animation.finished)))
        await until(frames(1))
      }
    } finally {
      clearTimeout(timer)
    }
    if (!over) return new Set()
    const targets = running().map((animation) => animation.effect?.target)
    return new Set(targets.filter((target) => target instanceof Element))
  }
  const withoutUnsettled = (rules, unsettled) => {
    const parentOf = (node) => {
      if (node.assignedSlot) return node.assignedSlot
      if (node.parentElement) return node.parentElement
      const root = node.getRootNode()
      return root instanceof ShadowRoot ? root.host : null
    }
    const covered = (node) => {
      if (!(node.element instanceof Element)) throw new Error("The rules gave a node without its element.")
      for (let current = node.element; current; current = parentOf(current)) {
        if (unsettled.has(current)) return true
      }
      return false
    }
    return rules.flatMap((rule) => {
      if (rule.id !== ${JSON.stringify(CONTRAST_RULE)} || unsettled.size === 0) return [rule]
      const nodes = rule.nodes.filter((node) => !covered(node))
      return nodes.length === 0 ? [] : [{ ...rule, nodes }]
    })
  }`
