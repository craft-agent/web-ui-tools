/** What the report's version names: the shape of the result. */
export const REPORT_VERSION = 1

/** The longest excerpt of a finding, a detail or a name taken from a page, in code points, its ellipsis included. */
export const MAX_EXCERPT = 200

/** How many findings a call returns when `limit` is left out. */
export const DEFAULT_LIMIT = 50

/** The most findings `limit` may ask for. */
export const MAX_LIMIT = 200

/** The most bytes of JSON a whole result takes; past it the lowest findings are cut, then the last entries of `not_run`, then the last blocked hosts. */
export const MAX_RESULT_BYTES = 65_536

/** The most entries of `not_run` a result lists; the rest are counted in `cut`. */
export const MAX_NOT_RUN = 100

/** The most blocked hosts a result lists; the rest are counted in `cut`. */
export const MAX_BLOCKED = 50

/** The most texts `ignore_console` takes. */
export const MAX_IGNORE_CONSOLE = 10

/** The most characters one `ignore_console` text has. */
export const MAX_IGNORE_TEXT = 200
