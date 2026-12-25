// What the Filter tester and Market conditions both need: the readings, a strategy's trades and one table look.
import { useMemo } from 'react'
import { api, once, useAsync } from './api'
import { sizeName, type StrategyInfo } from './app'
import { dollars, market, tradesOf, type Features, type TagFile } from './filter-core'

export const loadTags = (s: string) => once(`tags|${s}`, () => api<TagFile>(`/api/tags?s=${s}`))
export const loadFeatures = () => once('filter-features', () => api<Features>('/api/features'))
export const loadTrades = (s: string) => once(`filter-trades|${s}`, () => Promise.all([api<{ cols: string[]; rows: unknown[][] }>(`/api/trades?s=${s}`), loadTags(s)]).then(([g, f]) => tradesOf(g, f)))
/** The readings and the chosen strategy's trades. */
export function useData(s: string) {
  const state = useAsync(`filter-data|${s}`, async () => {
    const [features, trades] = await Promise.all([loadFeatures(), loadTrades(s)])
    return { s, features, trades }
  })
  const data = state.status === 'done' && state.data.s === s ? state.data : null
  const m = useMemo(() => (data ? market(data.features) : null), [data])
  return { state, data, m }
}

/** How the money on the $100,000 account is counted. */
export function sizeNote(info: StrategyInfo, set: { sz: string; risk: string; slip: string }) {
  const d = dollars(info, set), name = sizeName(d.sz, info.inst.micro, info.inst.code)
  return d.fixed ? `Money at ${name} on the $100,000 account, after costs.` : `Money at ${name} on the $100,000 account, after costs. Sizing by risk depends on the balance, so it is not used here.`
}

export const TABLE = 'w-full border-collapse text-sm tabular-nums'
export const TH = 'border-b border-neutral-700 px-2 py-1.5 text-right align-bottom text-xs font-medium text-neutral-400 first:pl-0 first:text-left last:pr-0'
export const TD = 'border-b border-neutral-800 px-2 py-1.5 text-right align-top whitespace-nowrap first:pl-0 first:text-left last:pr-0'
export const none = <span className="text-neutral-500">—</span>
export const pf = (v: number | null | undefined) => (v == null ? none : <span className={v < 1 ? 'text-red-300' : ''}>{v.toFixed(2)}</span>)
