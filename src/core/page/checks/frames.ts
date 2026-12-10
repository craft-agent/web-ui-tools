import { z } from "zod"
import type { DriverStep, DriverStepResult } from "../protocol"
import type { CheckNotRun } from "./spec"
import { WALK } from "./scripts"
import { readValue, stepWhole } from "./value"

const frameValue = z.strictObject({ frames: stepWhole })

/** Counts the frames with boxes in this document, without entering their documents. */
export const framesStep: DriverStep = {
  kind: "evaluate",
  script: `() => {
    ${WALK}
    let frames = 0
    walk(document, (element) => {
      if (element.localName !== "iframe" && element.localName !== "frame") return
      if (element.getClientRects().length === 0) return
      const { width, height } = element.getBoundingClientRect()
      if (width > 0 && height > 0) frames += 1
    })
    return { frames }
  }`,
}

/** Why the frames of a load were not checked, if it had any or the count was not read. */
export function framesNotRun(step: DriverStepResult): CheckNotRun | undefined {
  const read = readValue(step, frameValue)
  if (!("value" in read)) {
    return { reason: "frames_not_checked", detail: "The frames could not be counted." }
  }
  const { frames } = read.value
  if (frames > 0) return { reason: "frames_not_checked", detail: frames === 1 ? "1 frame" : `${frames} frames` }
}
