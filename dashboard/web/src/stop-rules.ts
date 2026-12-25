// When to stop using a strategy: the levels fixed by dashboard/stop_rules.py and where a run of daily results stands against them.
import { useGet } from './api'

/** Dollars for 1 MNQ after costs. A rule with under 30 trades has no levels. quiet: trading days without a new high. */
export type StopRule = { made: string; trades: number; stop?: number; watch?: number; usual?: number; quiet?: number; real?: number; alarm?: number; caught?: number }
export type StopRules = { method: { year: number; stop: number; watch: number }; rules: Record<string, StopRule> }
export type StopStatus = { drop: number; worst: number; since: number; state: 'normal' | 'watch' | 'stop' }
export const useStopRules = () => useGet<StopRules>('/api/stop-rules')

/** One result for every trading day, 0 without a trade. null: no rule. */
export function status(rule: StopRule | undefined, daily: readonly number[]): StopStatus | null {
  if (rule?.stop == null || rule.watch == null || rule.quiet == null) return null
  let sum = 0, top = 0, drop = 0, worst = 0, since = 0
  for (const v of daily) {
    sum += v
    since = sum >= top - 1e-6 ? 0 : since + 1
    top = Math.max(top, sum)
    drop = top - sum
    worst = Math.max(worst, drop)
  }
  const state = worst >= rule.stop - 1e-6 ? 'stop' : drop >= rule.watch - 1e-6 || since > rule.quiet ? 'watch' : 'normal'
  return { drop, worst, since, state }
}
