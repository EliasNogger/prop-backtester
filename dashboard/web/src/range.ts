// The pass chance as a range for the settings on the page. What is worked out stays until the page is reloaded.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from './app'
import type { RangeJob, Result } from './range-core'

/** missing: the background run has not made this strategy's versions yet. log: null when there are too few trades with real prices in this period. */
export type Range = { sz: string; end: string; near: number; log: Result | null; rows: Result[]; done: number; total: number; missing?: boolean; error?: string }
const kept = new Map<string, Range>()
export function useRange(on = true): { range: Range | null; own: Result | null; late: Result[]; versions: Result[]; finished: boolean } {
  const { set, plan } = useApp(), job: RangeJob = { s: set.s, per: set.per, sz: set.sz, slip: set.slip, stop: set.stop, keep: set.keep, deal: set.deal, news: set.news, cut: set.cut, pay: set.pay, fee: set.fee }
  const key = JSON.stringify([plan.id, job]), [, draw] = useState(0)
  useEffect(() => {
    const old = kept.get(key)
    if (!on || (old && (old.error || old.done === old.total) && !old.missing)) return
    // A short wait, so that quickly trying sizes does not start a run each time.
    let w: Worker | undefined
    const t = setTimeout(() => {
      const got: Range = { sz: set.sz, end: '', near: 0, log: null, rows: [], done: 0, total: 1 }
      const tell = (x: Partial<Range>) => { kept.set(key, { ...(kept.get(key) ?? got), ...x }); draw((n) => n + 1) }
      kept.delete(key)
      w = new Worker(new URL('./range.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = ({ data }: MessageEvent<Partial<Range>>) => { tell(data.rows ? { ...data, rows: [...(kept.get(key)?.rows ?? []), ...data.rows] } : data); if (!data.rows || data.done === data.total) w?.terminate() }
      w.onerror = (e) => { e.preventDefault(); tell({ error: e.message || 'The calculation stopped.' }) }
      w.postMessage({ plan, job })
    }, 400)
    return () => { clearTimeout(t); w?.terminate() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on])
  const range = kept.get(key) ?? null, rows = range?.rows
  return useMemo(() => ({
    range, own: rows?.find((r) => r.key === 'own') ?? null, late: (rows ?? []).filter((r) => r.key.startsWith('late')), versions: (rows ?? []).filter((r) => /^v\d/.test(r.key)), finished: !!range && range.done === range.total,
  }), [range, rows])
}
export const minutes = (r: Result) => Number(r.key.slice(4))
