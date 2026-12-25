// The robustness checks, made in the background by robust. Read only: nothing is worked out here.
import { useEffect, useState } from 'react'
import { api, useGet } from './api'
import { useApp } from './app'

export type Check = 'settings' | 'shuffle' | 'noise' | 'late' | 'regime' | 'walk'
export type Verdict = 'holds' | 'mixed' | 'fails'
export type Num = number | null
/** One entry per check: its page, its short name and its question. */
export const CHECKS: { id: Check; page: string; name: string; asks: string }[] = [
  { id: 'settings', page: 'other-settings', name: 'Other settings', asks: 'Does it still make money when its numbers are a little different?' },
  { id: 'shuffle', page: 'luck', name: 'Shuffled prices', asks: 'Could the same rules have done this well on a market without any pattern?' },
  { id: 'noise', page: 'noise', name: 'Noisy prices', asks: 'Does it survive slightly different prices?' },
  { id: 'late', page: 'noise', name: 'Late entries', asks: 'Does it survive entering late and paying more?' },
  { id: 'regime', page: 'regimes', name: 'Market changes', asks: 'Does it survive when one kind of market becomes much more common?' },
  { id: 'walk', page: 'walk-forward', name: 'Walk-forward', asks: 'Would settings picked from the past have made money in the year after?' },
]
/** First day of the three stretches of years every check looks at (THIRDS in robust/checks_run.py). */
export { THIRDS_FROM } from './last-day'
export type Status = { state: 'running' | 'stopped' | 'done' | 'none'; done?: number; total?: number; left?: number | null; at?: string; errors: number; runs?: number }
export type BoardRow = {
  id: string; logonly: boolean; verdicts: Partial<Record<Check, Verdict>>; pf: Num; equal: Num
  /** Stretches of years in which the strategy itself, with its own settings, lost money. */
  lost?: string[]
  share: Num; middle: Num; chance: Num; shuffled: Num; kept: Num; money: Num; late: Num; slip: Num; worst: Num; walk: Num; fixed: Num; pick: Num
}
export type Board = { status: Status; board: { rules: Record<Check, string>; runs: number; rows: BoardRow[] } | null }
export type Group = { kind: string; name: string; days: number; share: number; trades: number; few: boolean; pf: Num; band: [number, number, number, number][]; two: [number, number, number, number] }
export type Robust = {
  id: string; made: string; logonly?: boolean; runs: number; note: string; parts: string[]; rules: Record<Check, string>; thirds: string[]; verdicts: Partial<Record<Check, Verdict>>
  own?: { pf: number; pf3: Num[]; n: number[]; logged: number; equal: number }
  params?: { key: string; label: string; unit: string; value: number }[]
  /** One entry per version. reach: how far its settings could move (0 to 0.5). worst: the lowest profit factor of the three stretches of years. */
  settings?: { reach: number[]; pf: Num[]; worst: number[]; n: number[]; values: number[][]; near: number; share: number; money: number; middle: Num; rank: Num; few: number }
  sweep?: { key: string; x: number[]; pf: Num[]; pf3: Num[][]; n: number[] }[]
  /** pf[row of y][column of x] */
  map?: { a: string; b: string; x: number[]; y: number[]; pf: Num[][]; worst: number[][]; n: number[][] }
  shuffle?: { done: number; beat: number; chance: number; pf: number[]; middle: number; top: number }
  noise?: { done: number; level: number[]; pf: Num[]; money: number; middle: number; kept: Num }
  late?: { minutes: number[]; pf: Num[]; ticks: number[]; cost: Num[] }
  /** band per share: 5%, middle, 95% and the part of the outcomes that made money. two: the same at two thirds of all days. */
  regime: { shares: number[]; groups: Group[]; trades: number; pf: number }
  /** Dollars for 1 MNQ, added up. place: share of the versions that did worse that year than the one walk-forward picked. */
  walk?: { months: string[]; own: number[]; walk: number[]; average: number[]; years: { year: number; own: number; walk: number; average: number; place: number; values: number[] }[] }
  pick?: { versions: number; worse: number; loses: number; place: number; hist: number[]; before: number; after: number; usual: number } | null
}
/** The state of the background runs, asked again every few seconds while they are going. `stamp` changes when new results may be there. */
export function useBoard() {
  const [got, setGot] = useState<Board | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let live = true, timer = 0
    const ask = () => void api<Board>('/api/robust').then((b) => { if (live) { setGot(b); setError(''); timer = window.setTimeout(ask, b.status.state === 'running' ? 8000 : 60000) } }, (e: Error) => { if (live) { setError(e.message); timer = window.setTimeout(ask, 15000) } })
    ask()
    return () => { live = false; clearTimeout(timer) }
  }, [])
  const act = (what: 'start' | 'stop') => api<Status>(`/api/robust/${what}`, {}).then((status) => setGot((b) => b && { ...b, status }))
  return { board: got, error, act }
}
/** The stretches of years in which the strategy lost money with its own settings: then all its versions usually do. */
export const lostIn = (d: Robust) => d.thirds?.filter((_, i) => { const v = d.own?.pf3[i]; return v !== null && v !== undefined && v <= 1 }) ?? []
/** Everything known about the chosen strategy, or about another one. */
export function useRobust(id?: string) {
  const { set } = useApp()
  return useGet<Robust>(`/api/robust/${id ?? set.s}`)
}
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`
/** A setting's value as text: 10:30, 14 days, 2.5x. */
export function setting(p: { unit: string }, v: number) {
  const n = String(Number(v.toFixed(Math.abs(v) >= 100 ? 0 : 2))).replace('-', '−')
  return p.unit === 'min of day' ? clock(v) : p.unit === 'x' ? `${n}×` : p.unit === '%' ? `${n}%` : p.unit ? `${n} ${p.unit}` : n
}
