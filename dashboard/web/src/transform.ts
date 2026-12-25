// From the server's answers to rows and axes for the graphs.
import { fmtDayCount } from './format'
import type { BacktestResponse, CalendarReturns, CostSensitivity, ModelResult, MonteCarloResponse, SegmentKey, Series } from './types'

export type SortDir = 'asc' | 'desc'
/** What the account is compared with. phrase: inside a sentence, short: above a column. */
export type BenchmarkLabels = Record<'name' | 'phrase' | 'short' | 'tag', string>
type N = number | null

// ---- the account day by day ----
export type SeriesRow = { date: string; oos: boolean } & Record<'equity' | 'benchmark' | 'drawdown' | 'rollingSharpe' | 'rollingBeta', N>
export function seriesRows(s: Series): { rows: SeriesRow[] } {
  return { rows: s.dates.map((date, i) => ({ date, oos: s.is_oos[i], equity: s.equity[i], benchmark: s.benchmark_equity[i], drawdown: s.drawdown[i], rollingSharpe: s.rolling_sharpe[i], rollingBeta: s.rolling_beta[i] })) }
}
/** Where the last 30% begins, -1 when the account did not get there. */
export const firstOosIndex = (last: readonly boolean[]) => last.findIndex(Boolean)

// ---- axes ----
/** Round numbers inside a range, about `want` of them. */
export function niceTicks(from: number, to: number, want = 6): number[] {
  if (to <= from) return [from]
  const power = Math.floor(Math.log10((to - from) / want)), steps = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** power), within = (s: number) => [Math.ceil(from / s - 1e-9), Math.floor(to / s + 1e-9)]
  const miss = (s: number) => { const [a, z] = within(s); return Math.abs(z - a + 1 - want) }
  const step = steps.reduce((best, s) => (miss(s) < miss(best) ? s : best)), [a, z] = within(step)
  return Array.from({ length: Math.max(0, z - a + 1) }, (_, i) => +((a + i) * step).toFixed(Math.max(0, 1 - power)) || 0)
}
export type LogAxis = { domain: [number, number]; ticks: number[] }
/** A percent scale from the round number below to the one above. None for values that are not above zero. */
export function logAxis(low: number, high: number): LogAxis | null {
  if (!(low > 0 && high >= low && high < Infinity)) return null
  const marks: number[] = []
  for (let p = Math.floor(Math.log10(low)) - 1; p <= Math.log10(high) + 2; p++) marks.push(...[1, 1.5, 2, 3, 5, 7].map((k) => +(k * 10 ** p).toPrecision(6)))
  const a = marks.filter((m) => m <= low).length - 1, z = Math.max(a + 1, marks.findIndex((m) => m >= high)), all = marks.slice(a, z + 1)
  const tens = all.filter((m) => Number.isInteger(+Math.log10(m).toFixed(9)))
  return { domain: [marks[a], marks[z]], ticks: all.length > 9 && tens.length > 1 ? tens : all }
}
export function equityLogAxis(rows: readonly SeriesRow[], both: boolean) {
  const all = rows.flatMap((r) => (both ? [r.equity, r.benchmark] : [r.equity])).filter((v) => v !== null)
  return all.length ? logAxis(all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))) : null
}
/** Green for a gain, red for a loss, stronger towards `most`. */
export function divergingColor(v: N, most: number) {
  if (v === null || Number.isNaN(v)) return 'var(--color-neutral-900)'
  const part = Math.min(1, Math.abs(v) / most)
  return `color-mix(in srgb, ${v < 0 ? 'var(--down)' : 'var(--up)'} ${(part * 75).toFixed(0)}%, var(--color-neutral-800))`
}

// ---- month by month ----
export type CalendarCell = { value: number; partial: boolean }
export function calendarGrid(c: CalendarReturns) {
  const years = c.annual.toSorted((a, b) => a.year - b.year).map((y) => ({ ...y, months: Array.from({ length: 12 }, (_, k): CalendarCell | null => {
    const m = c.monthly.find((x) => x.year === y.year && x.month === k + 1)
    return m ? { value: m.strategy, partial: m.partial } : null
  }) }))
  return { years, bound: c.monthly.reduce((most, m) => Math.max(most, Math.abs(m.strategy)), 0.02) }
}

// ---- slippage ----
/** zero: the slippage at which the average day earns nothing. far: too far to the right to draw. */
export function costSweepView(c: CostSensitivity, part: SegmentKey, traded: BacktestResponse['metrics']['full']) {
  const most = c.cost_bps[c.cost_bps.length - 1], zero = c.break_even_bps[part], far = zero !== null && zero > most * 4
  return { rows: c.cost_bps.map((ticks, i) => ({ ticks, sharpe: c.sharpe[part]?.[i] ?? null })), zero, far, idle: traded?.ann_turnover === 0, end: zero === null || far || zero <= most ? most : Math.ceil(zero * 0.11) * 10 }
}

// ---- simulated futures ----
export type FanRow = { t: number; paths: number[] } & Record<keyof ModelResult['bands'], number>
export function fanRows({ bands: b, sample_paths: some }: ModelResult): FanRow[] {
  return Array.from(b.p50, (p50, t) => ({ t, p50, p5: b.p5[t], p25: b.p25[t], p75: b.p75[t], p95: b.p95[t], paths: some.map((p) => p[t]) }))
}
export const blockLengthLabel = ({ block_len_used: b }: MonteCarloResponse['resolved']) => (b.circular === b.stationary ? `${fmtDayCount(b.circular)}, on average for any length` : `${fmtDayCount(b.circular)}, for any length ${fmtDayCount(b.stationary)} on average`)
/** tail: the first and last bar also hold everything beyond them. */
export type HistRow = Record<'lo' | 'hi' | 'mid' | 'count' | 'share', number> & { tail: 'low' | 'high' | null }
export function histogramRows(counts: readonly number[], edges: readonly number[]): HistRow[] {
  if (counts.length + 1 !== edges.length) throw new Error('The bars and their edges do not belong together.')
  const all = counts.reduce((a, b) => a + b, 0) || 1, end = counts.length - 1
  return counts.map((count, i) => { const [lo, hi] = edges.slice(i, i + 2); return { count, lo, hi, mid: lo + (hi - lo) / 2, share: count / all, tail: i ? (i === end ? 'high' : null) : 'low' } })
}
