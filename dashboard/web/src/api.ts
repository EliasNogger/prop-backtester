// Requests to the local server. Answers are kept, so going back to a page or a setting shows it at once.
import { useEffect, useState } from 'react'
import { failure, type Async } from './state'

/** What went wrong with a request. status 0: there was no answer at all. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}
/** The server is starting again, or is off. The views ask again by themselves until it answers. */
export const AWAY = 'The dashboard’s own server does not answer. It may be starting again. This page goes on by itself as soon as it is back. If this stays longer than a minute, start the dashboard again.'
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, AWAY)
  }
  const data = await r.json().catch(() => undefined)
  if (!r.ok) throw new ApiError(r.status, typeof data?.detail === 'string' ? data.detail : `The server answered with ${r.status}.`)
  return data as T
}

const kept = new Map<string, Promise<unknown>>()
/** The same request is sent once; later calls get the same answer. A failed one is tried again. */
export function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = kept.get(key) as Promise<T> | undefined
  if (!p) {
    p = make()
    kept.set(key, p)
    if (kept.size > 80) kept.delete(kept.keys().next().value!)
    p.catch(() => kept.delete(key))
  }
  return p
}

/** Any slow work as a state for the views. `key` null: not yet. The last result stays on screen while the next one loads. */
export function useAsync<T>(key: string | null, make: () => Promise<T>): Async<T> & { busy: boolean } {
  const [got, setGot] = useState<{ key: string | null; state: Async<T> }>({ key: null, state: { status: 'idle' } })
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (key === null) return
    let live = true, later = 0
    once(key, make).then(
      (data) => live && setGot({ key, state: { status: 'done', data } }),
      (e: unknown) => {
        if (!live) return
        setGot({ key, state: failure(e) })
        if (e instanceof Error && e.message === AWAY) later = window.setTimeout(() => setRound((n) => n + 1), 3000)
      },
    )
    return () => {
      live = false
      window.clearTimeout(later)
    }
    // `make` belongs to `key`: the same key always means the same work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round])
  const busy = key !== null && got.key !== key
  if (busy && got.state.status !== 'done') return { status: 'loading', busy }
  return { ...got.state, busy }
}
export const usePost = <T,>(path: string, body: unknown | null) => useAsync<T>(body === null ? null : path + JSON.stringify(body), () => api<T>(path, body))
export const useGet = <T,>(path: string | null) => useAsync<T>(path, () => api<T>(path!))
