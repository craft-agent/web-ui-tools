import { errorsCheck } from "./errors"
import { requestsCheck } from "./requests"
import type { PageCheckSpec } from "./spec"

/** The checks of `check`, in the order of `PAGE_CHECKS`; a check is added by its module and an entry here. */
export const PAGE_CHECK_SPECS: readonly PageCheckSpec[] = [errorsCheck, requestsCheck]
