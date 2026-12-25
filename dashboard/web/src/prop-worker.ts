// The prop simulator's Monte Carlo, away from the page, so nothing freezes. Its long day-by-day paths are summed up here.
import type { Plan, Settings } from './app'
import { monteCarlo, type Day } from './prop'
import { quantileSorted } from './propsim/stats/summary'
import type { SimResult } from './propsim/spec/result'

export type FanRow = { t: number; p5: number; p25: number; p50: number; p75: number; p95: number; paths: number[] }
/** fan: the first round only. pass and fail: whole first attempts by day. */
export type Random = { sim: Omit<SimResult, 'trace'>; fan: FanRow[]; pass: number[]; fail: number[]; days: number | null; p90: number | null }

self.onmessage = (e: MessageEvent<{ id: number; days: Day[]; plan: Plan; set: Settings }>) => {
  const { id, days, plan, set } = e.data
  try {
    const { trace, ...sim } = monteCarlo(days, plan, set, { tracePaths: 2000 })
    const all = trace!.challenge, pass: number[] = [], fail: number[] = []
    for (const p of all) {
      const to = p.outcome === 'passed' ? pass : p.outcome === 'abandoned' ? null : fail, d = p.equity.length
      if (to) to[d] = (to[d] ?? 0) + 1
    }
    // As many days as 95% of the first rounds need. An account that is over keeps its last balance, so the bands count every one.
    const first = all.map((p) => p.equity.slice(0, p.stepBoundaries?.[0])), lengths = first.map((p) => p.length).sort((a, b) => a - b)
    const last = Math.max(5, Math.ceil(quantileSorted(lengths, 0.95))), step = Math.ceil(last / 300)
    const at = (p: number[], t: number) => (t ? p[Math.min(t, p.length) - 1] - plan.cap : 0), fan: FanRow[] = []
    for (let t = 0; t < last + step; t += step) {
      const v = first.map((p) => at(p, t)).sort((a, b) => a - b), q = (f: number) => quantileSorted(v, f)
      fan.push({ t, p5: q(0.05), p25: q(0.25), p50: q(0.5), p75: q(0.75), p95: q(0.95), paths: first.slice(0, 20).map((p) => at(p, t)) })
    }
    const won = all.filter((p) => p.outcome === 'passed').map((p) => p.equity.length).sort((a, b) => a - b), q = (f: number) => (won.length ? quantileSorted(won, f) : null)
    postMessage({ id, data: { sim, fan, pass: Array.from(pass, (v) => v ?? 0), fail: Array.from(fail, (v) => v ?? 0), days: q(0.5), p90: q(0.9) } satisfies Random })
  } catch (x) {
    postMessage({ id, error: x instanceof Error ? x.message : String(x) })
  }
}
