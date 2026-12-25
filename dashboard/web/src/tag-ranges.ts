// The average trade of each kind of market against zero and against the strategy's usual trade.
import { niceAxis } from './components/chart'
import type { Bucket } from './stat-calc'
import { FEW } from './tags'

/** side: the whole range is above or below zero. away: the whole range is above or below the overall average. */
export type Row = { name: string; n: number; m: number; lo: number; hi: number; side: 'up' | 'down' | null; away: boolean }

/** x: the group as the calculation returns it, missing when no trade is in it. No claim under FEW trades. */
export function row(name: string, x: Bucket | undefined, overall: number): Row {
  const { n = 0, m = 0, lo = 0, hi = 0 } = x ?? {}, enough = n >= FEW
  return { name, n, m, lo, hi, side: !enough ? null : lo > 0 ? 'up' : hi < 0 ? 'down' : null, away: enough && (lo > overall || hi < overall) }
}
/** One scale for every group, set by those with enough trades. With none, by the averages. */
export function scale(rows: Row[], overall: number) {
  const sure = rows.filter((r) => r.n >= FEW)
  return niceAxis([0, overall, ...(sure.length ? sure.flatMap((r) => [r.lo, r.hi]) : rows.filter((r) => r.n).map((r) => r.m))], 3)
}
/** Where a value sits, in percent of the scale, and whether it lies off it (-1 below, 1 above). */
export function place(v: number, [a, z]: [number, number]) {
  return { at: Math.max(0, Math.min(1, (v - a) / (z - a))) * 100, off: v < a ? -1 : v > z ? 1 : 0 }
}
