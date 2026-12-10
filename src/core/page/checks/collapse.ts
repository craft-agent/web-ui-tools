import type { FindingOfLoad } from "./spec"

/** The findings of one load with the same rule and excerpt as one, at the first's place, with `count` when it was found more than once. */
export function collapsed(findings: readonly FindingOfLoad[]): FindingOfLoad[] {
  const seen = new Map<string, { finding: FindingOfLoad; count: number }>()
  for (const finding of findings) {
    const key = JSON.stringify([finding.rule, finding.excerpt])
    const known = seen.get(key)
    if (known === undefined) seen.set(key, { finding, count: 1 })
    else known.count += 1
  }
  return [...seen.values()].map(({ finding, count }) => (count > 1 ? { ...finding, count } : finding))
}
