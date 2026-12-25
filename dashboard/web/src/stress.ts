// The stress test for the settings in the sidebar. What is worked out stays until the page is reloaded.
import { useEffect, useState } from 'react'
import { useApp } from './app'
import { calcSet } from './calc'
import type { Row, StressJob } from './stress-core'

export type Stress = { rows: Row[]; done: boolean; error?: string }
const kept = new Map<string, Stress>(), NONE: Stress = { rows: [], done: false }
export function useStress(): Stress {
  const { set, plan } = useApp(), settings = calcSet(set)
  const job: StressJob = { s: set.s, per: set.per, slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: set.cut }
  const key = JSON.stringify([plan.id, job, settings]), [, draw] = useState(0)
  useEffect(() => {
    const old = kept.get(key)
    if (old?.done || old?.error) return
    let w: Worker | undefined
    // A short wait, so that quickly trying sizes does not start a run each time.
    const t = setTimeout(() => {
      kept.set(key, { rows: [], done: false })
      w = new Worker(new URL('./stress.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = ({ data }: MessageEvent<{ row?: Row; done?: boolean; error?: string }>) => {
        const x = kept.get(key)!
        kept.set(key, data.row ? { ...x, rows: [...x.rows, data.row] } : { ...x, done: !!data.done, error: data.error })
        draw((n) => n + 1)
        if (!data.row) w?.terminate()
      }
      w.onerror = (e) => { e.preventDefault(); kept.set(key, { rows: [], done: false, error: e.message || 'The calculation stopped.' }); draw((n) => n + 1) }
      w.postMessage({ plan, job, settings })
    }, 300)
    return () => { clearTimeout(t); w?.terminate() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return kept.get(key) ?? NONE
}
