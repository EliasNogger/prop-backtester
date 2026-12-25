// Holding NQ with only as much of the money as makes its daily swings as large as the strategy's.
import type { SeriesRow } from './transform'

export function atRisk(rows: SeriesRow[]) {
  const ret = (key: 'equity' | 'benchmark') => rows.slice(1).map((r, i) => { const a = rows[i][key], b = r[key]; return a && b !== null ? b / a - 1 : 0 })
  const sd = (v: number[]) => { const mean = v.reduce((a, x) => a + x, 0) / v.length; return Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / (v.length - 1)) }
  const nq = ret('benchmark'), k = sd(ret('equity')) / sd(nq) || 0
  let v = rows[0]?.benchmark ?? null
  return { k, rows: rows.map((r, i) => ({ ...r, benchmark: v === null || r.benchmark === null ? null : i ? (v *= 1 + k * nq[i - 1]) : v })) }
}
