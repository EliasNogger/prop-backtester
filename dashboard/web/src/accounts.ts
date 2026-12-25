// Several accounts at once for the settings on the page. Finished results stay until the page is reloaded; one worker is kept, as it remembers the strategies it has opened.
import { useEffect, useState } from 'react'
import type { Group } from './accounts-core'
import type { Ask } from './accounts.worker'

export type Together = { sizes: (string | null)[]; bad: string[]; one: Group | null; same: Group | null; apart: Group | null; other: Group | null; pairs: { a: string; b: string; days: number; share: number }[] }
/** data null: nothing can be worked out for the first strategy. */
type Got = { ask: Ask; data: Together | null }
const kept = new Map<string, Got>()
let worker: Worker | null = null

export function useAccounts(ask: Ask | null): { got: Got | null; busy: boolean; done: number; total: number; error: string } {
  const key = ask && JSON.stringify(ask), ready = key ? kept.get(key) : undefined
  const [state, setState] = useState<{ key: string; done: number; total: number; error: string; last: Got | null }>({ key: '', done: 0, total: 1, error: '', last: null })
  useEffect(() => {
    if (!key || !ask || kept.has(key)) return
    let running = false
    const stop = () => { worker?.terminate(); worker = null; running = false }
    // A short wait, so that quickly trying choices does not start a run each time.
    const t = setTimeout(() => {
      worker ??= new Worker(new URL('./accounts.worker.ts', import.meta.url), { type: 'module' })
      running = true
      setState((s) => ({ ...s, key, done: 0, total: ask.pick.length, error: '' }))
      const fail = (error: string) => { stop(); setState((s) => ({ ...s, key, error })) }
      worker.onmessage = ({ data: m }: MessageEvent<{ data?: Together | null; error?: string; done?: number; total?: number }>) => {
        if (m.error) return fail(m.error)
        if (m.data === undefined) return setState((s) => ({ ...s, key, done: m.done!, total: m.total! }))
        running = false
        const got = { ask, data: m.data }
        kept.set(key, got)
        setState((s) => ({ ...s, key, last: got }))
      }
      worker.onerror = (e) => { e.preventDefault(); fail(e.message || 'The calculation stopped.') }
      worker.postMessage(ask)
    }, 400)
    return () => { clearTimeout(t); if (running) stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const now = state.key === key
  return { got: ready ?? state.last, busy: !!key && !ready && !(now && state.error), done: now ? state.done : 0, total: now ? state.total : 1, error: !ready && now ? state.error : '' }
}
