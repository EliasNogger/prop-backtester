// The market each trade of the log was opened in, joined by its number, and the filter on it.
import { useMemo } from 'react'
import type { Market, Trade } from './filter-core'
import { useData } from './filter-parts'
import { line, TAGS, type TagId } from './tags'

/** groups: per tag the group at the entry, null when not known. line: every known tag. short: the first four of the line. */
export type TradeTag = { groups: Record<TagId, number | null>; line: string; short: string }
export const NOT_KNOWN = 'not known'
export const tagTrades = (m: Market, trades: Trade[]) => new Map(trades.map((t): [number, TradeTag] => [t.n, {
  groups: Object.fromEntries(TAGS.map((x) => [x.id, x.trade(m, t)])) as TradeTag['groups'],
  line: line(m, t).join(', ') || NOT_KNOWN,
  short: line(m, t, ['trend', 'vix', 'exp', 'pd']).join(', ') || NOT_KNOWN,
}]))

/** A kind of tag and the number of one of its groups; empty while not chosen. */
export type TagPick = { id: TagId | ''; g: string }
export const isOn = (p: TagPick) => !!p.id && p.g !== ''
/** A trade whose tag is not known is in no group. */
export const fits = (x: TradeTag | undefined, picks: TagPick[]) => picks.every((p) => !isOn(p) || x?.groups[p.id as TagId] === Number(p.g))

/** By the log's numbers. null while loading, also while the answer is still another strategy's. Empty if it cannot be loaded. */
export function useTags(s: string) {
  const { state, data, m } = useData(s)
  const failed = state.status === 'error' && !state.busy
  return useMemo(() => (data && m ? tagTrades(m, data.trades) : failed ? new Map<number, TradeTag>() : null), [data, m, failed])
}
