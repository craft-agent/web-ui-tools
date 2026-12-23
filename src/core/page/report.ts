import { Buffer } from "node:buffer"
import { cut } from "../describe"
import type { CheckOutcome } from "./checks/spec"
import { MAX_BLOCKED, MAX_EXCERPT, MAX_NOT_RUN, MAX_RESULT_BYTES, REPORT_VERSION } from "./limits"
import type { PlannedLoad } from "./plan"
import type { DriverLoadReply } from "./protocol"
import type { RedirectedLoad } from "./redirected"
import {
  PAGE_CHECKS,
  PAGE_REPORT_NOTE,
  SEVERITIES,
  type BlockedHost,
  type Finding,
  type NotRun,
  type PageCheck,
  type PageReadOutput,
  type Severity,
  type SeverityCounts,
} from "./schemas"
import type { ColorScheme, Viewport } from "./viewport"

/** What the checks found in one load, and what the driver saw of the hosts the rule stopped. */
export type LoadResult = {
  load: PlannedLoad
  /** The checks that ran on the load, each with what it found. */
  checked: readonly { check: PageCheck; outcome: Extract<CheckOutcome, { ran: true }> }[]
  blocked: DriverLoadReply["blocked"]
  /** How many blocked hosts the driver itself left out of `blocked`. */
  blockedCut: number
}

/** What a report is built from. */
export type ReportInput = {
  /** The viewports and color schemes the call was held to, loaded or not. */
  viewports: readonly Viewport[]
  colorSchemes: readonly ColorScheme[]
  /** The loads that were read, in the plan's order; none when no engine could be used. */
  loads: readonly LoadResult[]
  /** In the order they are listed; the first `MAX_NOT_RUN` are kept, and the byte budget may leave out more from the end. */
  notRun: readonly NotRun[]
  /** The loads that ended at another address, in the plan's order; the result holds them all. */
  redirected: readonly RedirectedLoad[]
  /** The most findings to return. */
  limit: number
}

type Cut = NonNullable<PageReadOutput["cut"]>

/** What the checks counted over every load. */
type Tally = {
  /** The checks that ran on at least one load, in the order of `PAGE_CHECKS`. */
  checks: PageCheck[]
  counts: PageReadOutput["counts"]
  /** How many findings the driver's own bounds dropped, in all. */
  driverLeft: number
}

/** The hosts a result lists, and how many were left out. */
type BlockedList = { hosts: BlockedHost[]; left: number }

/** The lists of a result that lose their last entries to its bounds. */
type Lists = { findings: Finding[]; notRun: NotRun[]; blocked: BlockedHost[] }

/** How many entries of each list a result leaves out. */
type Left = Record<keyof Lists, number>

function bytesOf(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8")
}

/** A count a reply gave, kept to what a result's whole numbers hold: a negative or absurd one must not spoil the result. */
function whole(count: number): number {
  return Math.min(Math.max(count, 0), Number.MAX_SAFE_INTEGER)
}

function rankOf(severity: Severity): number {
  return SEVERITIES.indexOf(severity)
}

function compareText(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** The findings of one load, with the load's page, viewport and color scheme: failures first, then the checks' order, then as the check gave them. */
function findingsOf({ load, checked }: LoadResult): Finding[] {
  return checked
    .flatMap(({ outcome }) => outcome.findings)
    .map(({ check, rule, severity, ...rest }) => ({
      check,
      rule,
      severity,
      page: load.page.name,
      viewport: load.viewport.label,
      color_scheme: load.colorScheme,
      ...rest,
    }))
    .sort(
      (a, b) => rankOf(a.severity) - rankOf(b.severity) || PAGE_CHECKS.indexOf(a.check) - PAGE_CHECKS.indexOf(b.check),
    )
}

/** The counts of every check that ran, whatever is cut later: the findings listed, plus what the driver left out. */
function tallyOf(loads: readonly LoadResult[]): Tally {
  const tallies = new Map<PageCheck, SeverityCounts>()
  let driverLeft = 0
  for (const { checked } of loads) {
    for (const { check, outcome } of checked) {
      const counts = tallies.get(check) ?? { fail: 0, warn: 0 }
      for (const { severity } of outcome.findings) counts[severity] += 1
      for (const severity of SEVERITIES) {
        const left = outcome.leftOut?.[severity] ?? 0
        counts[severity] += left
        driverLeft += left
      }
      tallies.set(check, counts)
    }
  }
  const checks = PAGE_CHECKS.filter((check) => tallies.has(check))
  const counts = Object.fromEntries(
    checks.map((check) => {
      const { fail, warn } = tallies.get(check)!
      return [check, { fail: whole(fail), warn: whole(warn) }]
    }),
  )
  return { checks, counts, driverLeft: whole(driverLeft) }
}

/** The hosts of every load joined by host and port, the most requested first, and how many past `MAX_BLOCKED` the result leaves out, with the driver's own. */
function blockedOf(loads: readonly LoadResult[]): BlockedList {
  const joined = new Map<string, { host: string; port: number; count: number; kinds: Set<string> }>()
  let driverLeft = 0
  for (const { blocked, blockedCut } of loads) {
    driverLeft += blockedCut
    for (const entry of blocked) {
      const key = `${entry.port} ${entry.host}`
      const known = joined.get(key) ?? {
        host: cut(entry.host, MAX_EXCERPT),
        port: entry.port,
        count: 0,
        kinds: new Set(),
      }
      known.count += whole(entry.count)
      for (const kind of entry.kinds) known.kinds.add(cut(kind, MAX_EXCERPT))
      joined.set(key, known)
    }
  }
  const hosts = [...joined.values()]
    .map(({ host, port, count, kinds }) => ({ host, port, count: whole(count), kinds: [...kinds].sort() }))
    .sort((a, b) => b.count - a.count || compareText(a.host, b.host) || a.port - b.port)
  return { hosts: hosts.slice(0, MAX_BLOCKED), left: whole(driverLeft + Math.max(hosts.length - MAX_BLOCKED, 0)) }
}

/** The `cut` of a result: each list that lost entries, with how many; `undefined` when none did. */
function cutOf({ findings, notRun, blocked }: Left): Cut | undefined {
  const lost = {
    ...(findings > 0 && { findings: whole(findings) }),
    ...(notRun > 0 && { not_run: whole(notRun) }),
    ...(blocked > 0 && { blocked: whole(blocked) }),
  }
  return Object.keys(lost).length > 0 ? lost : undefined
}

/** The findings' indexes by the order they are left out: the lowest severity first, the last of a severity first. */
function dropOrder(findings: readonly Finding[]): number[] {
  return findings
    .map((finding, index) => ({ index, rank: rankOf(finding.severity) }))
    .sort((a, b) => b.rank - a.rank || b.index - a.index)
    .map(({ index }) => index)
}

/** The JSON bytes of the commas between `count` entries of a list. */
function gapBytes(count: number): number {
  return Math.max(count - 1, 0)
}

/**
 * The lists that stay and what was left out, so the result fits the byte budget: findings are left out in `dropOrder`
 * until at most `limit` remain and it fits; if it still does not fit with no finding left, entries of `not_run` go
 * from the end, and then blocked hosts from the end. `shellBytes` is the result's JSON with these three lists empty and
 * no `cut`, so `redirected`, which is never shortened, is whole in it; each entry's own JSON size is added, plus the
 * commas between entries and the `cut` they cause, so no step serializes the result again. `before` is what was left
 * out before this: the driver's own cut, the bound of `not_run` and the hosts past `MAX_BLOCKED`.
 */
function fitLists(lists: Lists, shellBytes: number, limit: number, before: Left): { kept: Lists; left: Left } {
  const findingSizes = lists.findings.map(bytesOf)
  const notRunSizes = lists.notRun.map(bytesOf)
  const blockedSizes = lists.blocked.map(bytesOf)
  const total = (sizes: readonly number[]) => sizes.reduce((sum, size) => sum + size, 0)
  let findingBytes = total(findingSizes)
  let notRunBytes = total(notRunSizes)
  let blockedBytes = total(blockedSizes)
  let findingsKept = lists.findings.length
  let notRunKept = lists.notRun.length
  let blockedKept = lists.blocked.length
  const leftNow = (): Left => ({
    findings: before.findings + lists.findings.length - findingsKept,
    notRun: before.notRun + lists.notRun.length - notRunKept,
    blocked: before.blocked + lists.blocked.length - blockedKept,
  })
  const fits = () => {
    const lost = cutOf(leftNow())
    const cutBytes = lost === undefined ? 0 : Buffer.byteLength(`,"cut":${JSON.stringify(lost)}`)
    const listBytes = findingBytes + notRunBytes + blockedBytes
    const gaps = gapBytes(findingsKept) + gapBytes(notRunKept) + gapBytes(blockedKept)
    return shellBytes + listBytes + gaps + cutBytes <= MAX_RESULT_BYTES
  }
  const dropped = new Set<number>()
  for (const index of dropOrder(lists.findings)) {
    if (findingsKept <= limit && fits()) break
    dropped.add(index)
    findingBytes -= findingSizes[index]!
    findingsKept -= 1
  }
  while (notRunKept > 0 && !fits()) {
    notRunKept -= 1
    notRunBytes -= notRunSizes[notRunKept]!
  }
  while (blockedKept > 0 && !fits()) {
    blockedKept -= 1
    blockedBytes -= blockedSizes[blockedKept]!
  }
  return {
    kept: {
      findings: lists.findings.filter((_, index) => !dropped.has(index)),
      notRun: lists.notRun.slice(0, notRunKept),
      blocked: lists.blocked.slice(0, blockedKept),
    },
    left: leftNow(),
  }
}

/**
 * Builds the result from what the checks found. `counts` cover every finding, the driver's own cut included. `not_run`
 * holds the first {@link MAX_NOT_RUN} entries. `limit` and then the byte budget of {@link MAX_RESULT_BYTES} leave
 * findings out from the lowest severity up, the last of a severity first, then entries of `not_run` and blocked hosts
 * from the end; what stays keeps its order. `redirected` is never shortened. `cut` is present only when something was
 * left out.
 */
export function buildReport(input: ReportInput): PageReadOutput {
  const findings = input.loads.flatMap(findingsOf)
  const { checks, counts, driverLeft } = tallyOf(input.loads)
  const blocked = blockedOf(input.loads)
  const notRun = input.notRun.slice(0, MAX_NOT_RUN)
  const assemble = (kept: Lists, lost: Cut | undefined): PageReadOutput => ({
    report_version: REPORT_VERSION,
    viewports: input.viewports.map(({ label }) => label),
    color_schemes: [...input.colorSchemes],
    checks,
    not_run: kept.notRun,
    redirected: [...input.redirected],
    findings: kept.findings,
    blocked: kept.blocked,
    counts,
    ...(lost !== undefined && { cut: lost }),
    note: PAGE_REPORT_NOTE,
  })
  const before = { findings: driverLeft, notRun: input.notRun.length - notRun.length, blocked: blocked.left }
  const empty: Lists = { findings: [], notRun: [], blocked: [] }
  const { kept, left } = fitLists(
    { findings, notRun, blocked: blocked.hosts },
    bytesOf(assemble(empty, undefined)),
    input.limit,
    before,
  )
  return assemble(kept, cutOf(left))
}
