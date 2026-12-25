// Shares the strategies of the Compare page over a few workers. What is worked out stays until the page is reloaded.
import { useEffect, useState } from 'react'
import type { Plan } from './app'
import type { Ask, Cell } from './compare-core'

export type Got = { done: Map<string, Cell | null>; failed: Map<string, string> }
const kept = new Map<string, Got>()

function start(got: Got, plan: Plan, ids: string[], job: Omit<Ask, 's'>, tell: () => void) {
  const left = ids.filter((s) => !got.done.has(s)), cores = navigator.hardwareConcurrency || 4
  got.failed.clear()
  // Half of the processor, so the rest of the computer stays usable.
  const workers = Array.from({ length: Math.min(6, Math.max(1, Math.floor(cores / 2)), left.length) }, () => new Worker(new URL('./compare-worker.ts', import.meta.url), { type: 'module' }))
  const end = () => workers.forEach((w) => w.terminate())
  for (const w of workers) {
    let now: string | undefined
    const next = () => {
      now = left.shift()
      if (now) w.postMessage({ plan, job: { ...job, s: now } })
      else w.terminate()
    }
    w.onmessage = ({ data }: MessageEvent<{ id: string; data?: Cell | null; error?: string }>) => {
      if (data.error === undefined) got.done.set(data.id, data.data ?? null)
      else got.failed.set(data.id, data.error)
      next()
      tell()
    }
    w.onerror = (e) => {
      e.preventDefault()
      if (!now) return
      got.failed.set(now, e.message || 'The calculation stopped.')
      next()
      tell()
    }
    next()
  }
  return end
}
/** job null: nothing to work out. Another plan or setting stops the search that was running. */
export function useStrategies(plan: Plan, ids: string[], job: Omit<Ask, 's'> | null): Got {
  const key = job ? JSON.stringify([plan.id, job]) : ''
  if (!kept.has(key)) kept.set(key, { done: new Map(), failed: new Map() })
  const got = kept.get(key)!, [, draw] = useState(0)
  useEffect(() => {
    if (job) return start(got, plan, ids, job, () => draw((n) => n + 1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ids.join()])
  return got
}
