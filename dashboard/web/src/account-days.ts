import { useEffect, useState } from 'react'
import type { DaysAsk, PassDays } from './account-days.worker'

/** Filled in one account at a time. An account not reached yet is missing from the list. */
export function useAccountDays(ask: DaysAsk | null): { out: PassDays[]; error: string } {
  const key = ask && JSON.stringify(ask)
  const [got, setGot] = useState<{ key: string | null; out: PassDays[]; error: string }>({ key: null, out: [], error: '' })
  useEffect(() => {
    if (!key || !ask) return
    const worker = new Worker(new URL('./account-days.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ out?: PassDays[]; error?: string }>) => setGot({ key, out: data.out ?? [], error: data.error ?? '' })
    worker.onerror = (e) => { e.preventDefault(); setGot({ key, out: [], error: e.message || 'The calculation stopped.' }) }
    worker.postMessage(ask)
    return () => worker.terminate()
    // The key says what is asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return got.key === key ? got : { out: [], error: '' }
}
