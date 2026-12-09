import { accessibilityCheck } from "./accessibility"
import { errorsCheck } from "./errors"
import { focusCheck } from "./focus"
import { imagesCheck } from "./images"
import { overflowCheck } from "./overflow"
import { requestsCheck } from "./requests"
import type { PageCheckSpec } from "./spec"

/** The checks of `check`, in the order their steps run in the page. */
export const PAGE_CHECK_SPECS: readonly PageCheckSpec[] = [
  overflowCheck,
  imagesCheck,
  errorsCheck,
  requestsCheck,
  accessibilityCheck,
  focusCheck,
]
