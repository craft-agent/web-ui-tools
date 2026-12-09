import { z } from "zod"
import { cut } from "../../describe"
import { endpointOf } from "../endpoint"
import { MAX_EXCERPT } from "../limits"
import type { DriverStep } from "../protocol"
import { SELECTOR_OF, WALK } from "./scripts"
import { collapsed } from "./collapse"
import type { FindingOfLoad, LoadChecked, PageCheckSpec } from "./spec"
import { readValue, stepText, stepWhole } from "./value"

const CHECK = "images"
/** How many images of each kind are listed before counting the rest. */
const MAX_IMAGES = 50
/** The time all decodes share, in milliseconds. */
const DECODE_MS = 2_000
/** How much of an image source the step gives, enough to read its host and port. */
const URL_UNITS = 2_048
/** How much of a data URL it gives, without carrying the image's data. */
const DATA_URL_UNITS = 64

const imageEntry = z.strictObject({ selector: stepText, url: stepText })
const imageValue = z.strictObject({
  broken: z.array(imageEntry).max(MAX_IMAGES),
  brokenMore: stepWhole,
  loading: z.array(imageEntry).max(MAX_IMAGES),
  loadingMore: stepWhole,
})

/** Reads image states, giving zero-width images one shared window to decode. */
const imagesStep: DriverStep = {
  kind: "evaluate",
  arg: { max: MAX_IMAGES, decodeMs: DECODE_MS },
  script: `async ({ max, decodeMs }) => {
    ${WALK}
    ${SELECTOR_OF}
    const dataScheme = "data:"
    const images = []
    const candidates = []
    walk(document, (element) => {
      if (!(element instanceof HTMLImageElement)) return
      const source = element.currentSrc || element.src
      if (typeof source !== "string" || source === "") return
      const complete = element.complete
      if (complete ? element.naturalWidth !== 0 : element.loading === "lazy") return
      const isData = source.slice(0, dataScheme.length).toLowerCase() === dataScheme
      const url = source.slice(0, isData ? ${DATA_URL_UNITS} : ${URL_UNITS})
      const image = { element, url, state: "loading" }
      images.push(image)
      if (complete) candidates.push(image)
    })
    async function decode(image) {
      try {
        await image.element.decode()
        image.state = "fine"
      } catch {
        image.state = "broken"
      }
    }
    if (candidates.length > 0) {
      let timer
      try {
        const deadline = new Promise((resolve) => { timer = setTimeout(resolve, decodeMs) })
        await Promise.race([deadline, Promise.all(candidates.map(decode))])
      } finally {
        clearTimeout(timer)
      }
    }
    const broken = []
    const loading = []
    let brokenMore = 0
    let loadingMore = 0
    for (const { element, url, state } of images) {
      if (state === "fine") continue
      const kept = state === "broken" ? broken : loading
      if (kept.length < max) kept.push({ selector: selectorOf(element), url })
      else if (state === "broken") brokenMore += 1
      else loadingMore += 1
    }
    return { broken, brokenMore, loading, loadingMore }
  }`,
}

function findingOf({ selector, url }: z.output<typeof imageEntry>, severity: FindingOfLoad["severity"]): FindingOfLoad {
  return {
    check: CHECK,
    rule: severity === "fail" ? "image_broken" : "image_loading",
    severity,
    selector: cut(selector, MAX_EXCERPT),
    excerpt: cut(url, MAX_EXCERPT),
  }
}

function wasBlocked(url: string, blocked: LoadChecked["reply"]["blocked"]): boolean {
  const endpoint = endpointOf(url)
  return endpoint !== undefined && blocked.some(({ host, port }) => host === endpoint.host && port === endpoint.port)
}

/** An image that cannot be shown or is still loading, except for a failure the host rule caused. */
export const imagesCheck: PageCheckSpec = {
  name: CHECK,
  needsReadyPage: true,
  steps: () => [imagesStep],
  run({ reply, steps }) {
    const read = readValue(steps[0], imageValue)
    if (!("value" in read)) return read
    const { broken, brokenMore, loading, loadingMore } = read.value
    return {
      ran: true,
      findings: collapsed([
        ...broken.filter(({ url }) => !wasBlocked(url, reply.blocked)).map((image) => findingOf(image, "fail")),
        ...loading.map((image) => findingOf(image, "warn")),
      ]),
      ...((brokenMore > 0 || loadingMore > 0) && { leftOut: { fail: brokenMore, warn: loadingMore } }),
    }
  },
}
