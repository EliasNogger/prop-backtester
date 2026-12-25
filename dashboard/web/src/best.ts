// The best-strategy search: shares the strategies over a few workers and keeps every finished search until the page is reloaded.
import { useEffect, useState } from 'react'
import { blocked } from './all-data'
import { GOALS, YEARS, type Ask, type Best, type How, type One } from './best-core'
import type { Order } from './best.worker'

const kept = new Map<string, Best>()
const empty = (total: number): Best => ({ best: { money: [], safe: [], pass: [] }, left: [], failed: [], done: 0, total, tried: 0, finished: total === 0 })

function start(key: string, { plan, strategies, slip, keep, deal, news, years }: Ask, how: How, tell: (b: Best) => void) {
  const s = empty(strategies.length), queue = strategies.filter((x) => !blocked(x, plan).length), cores = navigator.hardwareConcurrency || 4
  for (const x of strategies) if (blocked(x, plan).length) { s.left.push([x.id, 'hours']); s.done++ }
  // Half of the processor, so the rest of the computer stays usable.
  const workers = Array.from({ length: Math.min(6, Math.max(1, Math.floor(cores / 2)), queue.length) }, () => new Worker(new URL('./best.worker.ts', import.meta.url), { type: 'module' }))
  const end = () => workers.forEach((w) => w.terminate())
  const count = () => {
    s.finished = s.done === s.total
    // A search with a failure is not kept, so opening the page again tries once more.
    if (s.finished) { if (!s.failed.length) kept.set(key, s); end() }
    tell({ ...s, best: { money: [...s.best.money], safe: [...s.best.safe], pass: [...s.best.pass] }, left: [...s.left], failed: [...s.failed] })
  }
  let alive = workers.length
  for (const w of workers) {
    let now: string | undefined
    const next = () => {
      const info = queue.shift()
      now = info?.id
      if (info) w.postMessage({ info, plan, ask: { slip, keep, deal, news, years }, how } satisfies Order)
    }
    const failed = (id: string, why: string) => { s.failed.push([id, why]); s.done++; next(); count() }
    w.onmessage = ({ data }: MessageEvent<{ id: string; data?: One; error?: string }>) => {
      const got = data.data
      if (!got) return failed(data.id, data.error ?? 'unknown')
      if (got.why) s.left.push([got.s, got.why])
      for (const g of GOALS) if (got.best[g]) s.best[g].push(got.best[g])
      s.tried += got.tried
      s.done++
      next()
      count()
    }
    // The worker catches what goes wrong in a strategy itself, so this one is gone: the others take over, and without any left the rest has failed.
    w.onerror = (e) => {
      e.preventDefault()
      const why = e.message || 'The calculation stopped.', lost = now ? [now] : []
      now = undefined
      if (--alive === 0) lost.push(...queue.splice(0).map((x) => x.id))
      for (const id of lost) { s.failed.push([id, why]); s.done++ }
      w.terminate()
      count()
    }
    next()
  }
  count()
  return end
}
/** Grows as the strategies are finished. A change of plan or settings stops the running search. */
export function useBest(ask: Ask, how: How = 'peak'): Best {
  const key = JSON.stringify([ask.plan.id, ask.slip, ask.keep, ask.deal, ask.news, ask.years ?? YEARS, how, ask.strategies.map((x) => x.id)])
  const [got, setGot] = useState<{ key: string; s: Best } | null>(null)
  useEffect(() => {
    if (kept.has(key)) return
    return start(key, ask, how, (s) => setGot({ key, s }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return kept.get(key) ?? (got?.key === key ? got.s : empty(ask.strategies.length))
}
