// Random histories for the evaluation and payouts pages, worked out in prop-worker.ts.
import { useAsync } from './api'
import { useApp, type Plan, type Settings } from './app'
import { loadDays, type Day } from './prop'
import type { Random } from './prop-worker'

let worker: Worker | undefined, last = 0
const waiting = new Map<number, { ok: (r: Random) => void; bad: (e: Error) => void }>()
function random(days: Day[], plan: Plan, set: Settings) {
  if (!worker) {
    worker = new Worker(new URL('./prop-worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) w?.bad(new Error(data.error))
      else w?.ok(data.data)
    }
    worker.onerror = (e) => {
      waiting.forEach((w) => w.bad(new Error(e.message || 'The simulation could not start.')))
      waiting.clear()
      worker = undefined
    }
  }
  return new Promise<Random>((ok, bad) => {
    waiting.set(++last, { ok, bad })
    worker!.postMessage({ id: last, days, plan, set })
  })
}
const keyOf = (s: Settings) => JSON.stringify([s.s, s.plan, s.per, s.sz, s.slip, s.stop, s.keep, s.deal, s.news, s.cut])
const TOO_FEW = 'At this size almost no trade fits the account. Choose a larger size or risk.'
/** 2,000 random journeys at the current settings. */
export function useRandom(on = true) {
  const { set, plan } = useApp()
  return useAsync(on ? `random|${keyOf(set)}|${set.pay}${set.fee}` : null, async () => {
    const days = await loadDays(set)
    if (days.length < 5) throw new Error(TOO_FEW)
    return random(days, plan, set)
  })
}
