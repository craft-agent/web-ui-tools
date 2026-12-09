import { Buffer } from "node:buffer"
import { cut } from "../describe"
import type { CheckOutcome } from "./checks/spec"
import { MAX_BLOCKED, MAX_EXCERPT, MAX_RESULT_BYTES, REPORT_VERSION } from "./limits"
import type { PlannedLoad } from "./plan"
import type { DriverLoadReply } from "./protocol"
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
  /** Never cut: the result's byte budget counts it, and its size is bounded by the loads and the checks. */
  notRun: readonly NotRun[]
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
function cutOf(findings: number, blocked: number): Cut | undefined {
  const lost = { ...(findings > 0 && { findings: whole(findings) }), ...(blocked > 0 && { blocked: whole(blocked) }) }
  return Object.keys(lost).length > 0 ? lost : undefined
}

/** The findings' indexes by the order they are left out: the lowest severity first, the last of a severity first. */
function dropOrder(findings: readonly Finding[]): number[] {
  return findings
    .map((finding, index) => ({ index, rank: rankOf(finding.severity) }))
    .sort((a, b) => b.rank - a.rank || b.index - a.index)
    .map(({ index }) => index)
}

/**
 * The indexes of the findings that stay: findings are left out in `dropOrder` until at most `limit` remain and the
 * whole result fits the byte budget. `shellBytes` is the result's JSON with no finding and no `cut`; each finding's own
 * JSON size is added, plus the commas between findings and the `cut` they cause, so no step serializes the result again.
 */
function fitFindings(
  findings: readonly Finding[],
  shellBytes: number,
  limit: number,
  left: { driver: number; blocked: number },
): number[] {
  const sizes = findings.map(bytesOf)
  let bytes = sizes.reduce((sum, size) => sum + size, 0)
  let remaining = findings.length
  const dropped = new Set<number>()
  const resultBytes = () => {
    const lost = cutOf(left.driver + findings.length - remaining, left.blocked)
    const cutBytes = lost === undefined ? 0 : Buffer.byteLength(`,"cut":${JSON.stringify(lost)}`)
    return shellBytes + bytes + Math.max(remaining - 1, 0) + cutBytes
  }
  for (const index of dropOrder(findings)) {
    if (remaining <= limit && resultBytes() <= MAX_RESULT_BYTES) break
    dropped.add(index)
    bytes -= sizes[index]!
    remaining -= 1
  }
  return findings.flatMap((_, index) => (dropped.has(index) ? [] : [index]))
}

/**
 * Builds the result from what the checks found. `counts` cover every finding, the driver's own cut included. `limit`
 * and then the byte budget of {@link MAX_RESULT_BYTES} leave findings out from the lowest severity up, the last of
 * a severity first; the findings that stay keep their order. `cut` is present only when something was left out.
 */
export function buildReport(input: ReportInput): PageReadOutput {
  const findings = input.loads.flatMap(findingsOf)
  const { checks, counts, driverLeft } = tallyOf(input.loads)
  const blocked = blockedOf(input.loads)
  const assemble = (kept: readonly Finding[], lost: Cut | undefined): PageReadOutput => ({
    report_version: REPORT_VERSION,
    viewports: input.viewports.map(({ label }) => label),
    color_schemes: [...input.colorSchemes],
    checks,
    not_run: [...input.notRun],
    findings: [...kept],
    blocked: blocked.hosts,
    counts,
    ...(lost !== undefined && { cut: lost }),
    note: PAGE_REPORT_NOTE,
  })
  const left = { driver: driverLeft, blocked: blocked.left }
  const stay = fitFindings(findings, bytesOf(assemble([], undefined)), input.limit, left)
  return assemble(
    stay.map((index) => findings[index]!),
    cutOf(left.driver + findings.length - stay.length, left.blocked),
  )
}
