// The plan finder's search: shares the plans over a few workers and keeps every finished search until the page is reloaded.
import { useEffect, useState } from 'react'
import type { Plan } from './app'
import type { Job, scan } from './finder-core'

export type Result = ReturnType<typeof scan>
export type Search = { done: Map<string, Result>; failed: [string, string][]; total: number; finished: boolean }
const kept = new Map<string, Search>()
let stop: (() => void) | null = null

function start(key: string, plans: Plan[], micro: boolean, job: Job, tell: (s: Search) => void) {
  stop?.()
  const s: Search = { done: new Map(), failed: [], total: plans.length, finished: false }, left = [...plans], cores = navigator.hardwareConcurrency || 4
  // Half of the processor, so the rest of the computer stays usable.
  const workers = Array.from({ length: Math.min(6, Math.max(1, Math.floor(cores / 2)), plans.length) }, () => new Worker(new URL('./finder.worker.ts', import.meta.url), { type: 'module' }))
  const end = () => { workers.forEach((w) => w.terminate()); if (stop === end) stop = null }
  stop = end
  const count = () => {
    s.finished = s.done.size + s.failed.length === s.total
    if (s.finished) { if (!s.failed.length) kept.set(key, s); end() }
    tell({ ...s })
  }
  for (const w of workers) {
    let now: Plan | undefined
    const next = () => { now = left.shift(); if (now) w.postMessage({ plan: now, micro, job }) }
    w.onmessage = ({ data }: MessageEvent<{ id: string; data?: Result; error?: string }>) => {
      if (data.data) s.done.set(data.id, data.data)
      else s.failed.push([data.id, data.error ?? 'unknown'])
      next()
      count()
    }
    w.onerror = (e) => { e.preventDefault(); if (now) { s.failed.push([now.id, e.message || 'The calculation stopped.']); next(); count() } }
    next()
  }
  return end
}
export function useSearch(plans: Plan[], micro: boolean, job: Job | null): Search | null {
  const key = job && JSON.stringify([job, plans.map((p) => p.id)]), [got, setGot] = useState<{ key: string; s: Search } | null>(null)
  useEffect(() => {
    if (!key || !job || kept.has(key)) return
    return start(key, plans, micro, job, (s) => setGot({ key, s }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return !key ? null : kept.get(key) ?? (got?.key === key ? got.s : { done: new Map(), failed: [], total: plans.length, finished: false })
}
