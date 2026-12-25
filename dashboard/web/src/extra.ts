// Random entries, the S&P test and the look-ahead test, made in the background by robust. Read only: nothing is worked out here.
import { useEffect, useState } from 'react'
import { api, useGet } from './api'
import { useApp } from './app'
import type { Num } from './robust'

export type EntryVerdict = 'adds' | 'none' | 'unclear' | 'cannot'
export type MarketVerdict = 'works' | 'weak' | 'not' | 'cannot' | 'no'
export type EntryRow = { id: string; a: EntryVerdict; day: EntryVerdict; b: EntryVerdict; n: number; avg: Num; pf: Num; beatA: Num; beatDay: Num; beatB: Num }
export type MarketRow = { id: string; verdict: MarketVerdict; nq: Num; es: Num; n: number | null; scaled: Num }
type Four = [Num, Num, Num, Num]
/** beat: share of the draws the real entries did better than; avg: the middle draw. All years first, then the three stretches. */
export type Draws = { verdict: EntryVerdict; beat: Four; avg: Four; pf: Num; trades: number; values: number[] }
export type Entries = {
  row: EntryRow; stretches: string[]; draws: number; real: { avg: Four; pf: Num; n: number[] }; own: { avg: Num; pf: Num }; a: Draws; day: Draws; b: Draws
  listed: number; missing: number; skipped: number; inside: number; nostop: number; target: number; overnight: number; nights: number; latest: string; longs: number; same: number
}
export type Figures = { n: number; pf: Num; avg: Num }
export type Market = {
  row: MarketRow; verdict: MarketVerdict; why?: string; nq?: Figures[]; es?: Figures[]; scaled?: Figures[] | null; stretches: string[]; since: string; to: string; ratio: number; filled: number; left_out: number
}
export type AheadVerdict = 'ahead' | 'clean' | 'cannot' | 'no'
export type AheadRow = { id: string; verdict: AheadVerdict; tries: number; hits: number; twin: [number, number]; n: number | null }
export type Kind = 'entry' | 'exit' | 'quiet'
/** at, entry, exit: minutes since 1970 on the New York clock. exit is null while the trade was still open. */
export type Example = { kind: Kind; at: number; open: boolean; entry: number; exit: number | null; side: number; changed: number }
export type Ahead = { row: AheadRow; verdict: AheadVerdict; why: string | null; tries: Partial<Record<Kind, number>>; hits: Partial<Record<Kind, number>>; examples: Example[]; n: number | null; twin: [number, number]; opens: number }
export type Summary<R> = { state: 'running' | 'stopped' | 'done' | null; done: number | null; total: number | null; errors: number; rows: R[] }

type What = 'entries' | 'other' | 'ahead'
/** One line per strategy, asked again while the background run is going. */
export function useSummary<R>(what: What) {
  const [got, setGot] = useState<Summary<R> | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let live = true, timer = 0
    const ask = () => void api<Summary<R>>(`/api/extra/${what}`).then((s) => { if (live) { setGot(s); setError(''); timer = window.setTimeout(ask, s.state === 'done' ? 60000 : 8000) } }, (e: Error) => { if (live) { setError(e.message); timer = window.setTimeout(ask, 15000) } })
    ask()
    return () => { live = false; clearTimeout(timer) }
  }, [what])
  return { got, error }
}
/** The chosen strategy's own result. */
export function useExtra<T>(what: What) {
  const { set } = useApp()
  return useGet<T>(`/api/extra/${what}/${set.s}`)
}
export const ENTRY_WORD: Record<EntryVerdict, string> = { adds: 'Entry adds something', none: 'No sign of it', unclear: 'Unclear', cannot: 'Cannot tell' }
export const MARKET_WORD: Record<MarketVerdict, string> = { works: 'Also works', weak: 'Weak', not: 'Does not carry over', cannot: 'Too few trades', no: 'Not possible' }
export const AHEAD_WORD: Record<AheadVerdict, string> = { ahead: 'Looks ahead', clean: 'No look-ahead found', cannot: 'Cannot tell', no: 'Not possible' }
export const tone = (v: EntryVerdict | MarketVerdict | AheadVerdict) => (v === 'adds' || v === 'works' || v === 'clean' ? 'text-emerald-300' : v === 'none' || v === 'not' || v === 'ahead' ? 'text-red-300' : v === 'cannot' || v === 'no' ? 'text-neutral-400' : 'text-neutral-200')
/** The line after the look-ahead verdict. */
export function aheadLine(d: Pick<Ahead, 'verdict' | 'why' | 'n' | 'row'>) {
  if (d.verdict === 'ahead') return `${d.row.hits} of ${d.row.tries} tries changed what it had already done.`
  if (d.verdict === 'clean') return `${d.row.tries} tries, nothing it had already done changed.`
  if (d.verdict === 'no') return d.why ?? ''
  return d.row.tries ? 'The planted cheat was not caught often enough, so this says nothing about the strategy.' : `Too few trades (${d.n}).`
}
const AT: Record<Kind, string> = { entry: 'At an entry', exit: 'At an exit', quiet: 'On a day without a trade' }
export const when = (m: number) => { const s = new Date(m * 60000).toISOString(); return { day: s.slice(0, 10), time: s.slice(11, 16) } }
/** What came out differently once the later prices were made up. */
export function changed(x: Example) {
  const a = when(x.entry), b = x.exit == null ? null : when(x.exit), day = when(x.at).day, at = (t: { day: string; time: string }) => (t.day === day ? t.time : `${t.day} ${t.time}`)
  return `${AT[x.kind]}: the trade entered ${at(a)}${b ? `, out ${at(b)},` : ''} was not the same.`
}
/** How far the run is, in words; empty when it is finished. */
export function progress(s: Summary<unknown>) {
  if (s.state === 'done') return s.errors ? `${s.errors} could not be worked out.` : ''
  if (!s.state) return 'Not worked out yet. It starts after the other robustness checks.'
  return `${s.state === 'running' ? 'Being worked out in the background' : 'Stopped'}: ${s.done} of ${s.total} strategies ready.`
}
/** Share of draws beaten, never rounded to all or none when it is not. */
export function beaten(v: Num) {
  if (v == null) return '–'
  const n = Math.round(v * 100)
  return n === 100 && v < 1 ? '99.9%' : n === 0 && v > 0 ? 'under 1%' : (n === 95 && v <= 0.95) ? '94.9%' : (n === 80 && v < 0.8) ? '79%' : `${n}%`
}
