// The kinds of market a trade or a day is sorted into. One list for every page. The limits were set before any result was looked at: do not move them to make a strategy look better.
import { minutes, reading, weekday, WEEKDAYS, type Daily, type Market, type Trade } from './filter-core'

export type TagId = 'trend' | 'adx' | 'vol' | 'vix' | 'grow' | 'gap' | 'exp' | 'pd' | 'on' | 'vwap' | 'weekday'
type Moment = Pick<Trade, 'd' | 'et' | 'tag'>
/** groups: name in tables, short in a line of tags. day: the group of a whole day, for what is known before it starts; null when it is not known. trade: the group at the entry. */
export type Tag = { id: TagId; title: string; note: string; groups: { name: string; short: string }[]; day?: (m: Market, d: string) => number | null; trade: (m: Market, t: Moment) => number | null }

/** cuts: v belongs to the group after every cut it has reached. */
const place = (v: number | null, cuts: number[]) => (v === null ? null : cuts.filter((c) => v >= c).length)
const names = (...g: [string, string][]) => g.map(([name, short]) => ({ name, short }))
function daily(id: TagId, k: Daily, title: string, note: string, cuts: number[], groups: Tag['groups']): Tag {
  const day = (m: Market, d: string) => place(m.at(d, k), cuts)
  return { id, title, note, groups, day, trade: (m, t) => day(m, t.d) }
}
const range = (id: 'pd' | 'on', title: string, note: string, high: string): Tag => ({ id, title, note, groups: names(['Below the low', `below ${high} low`], ['Inside', `inside ${high} range`], ['Above the high', `above ${high} high`]), trade: (_, t) => (t.tag[id] === null ? null : t.tag[id]! + 1) })
const week = (d: string) => { const w = weekday(d); return w >= 1 && w <= 5 ? w - 1 : null }

export const TAGS: Tag[] = [
  daily('trend', 'ma50', 'Up or down trend', 'The close before the day against its 50-day average.', [1e-9], names(['Below the average', 'downtrend'], ['Above the average', 'uptrend'])),
  daily('adx', 'adx', 'Trend strength', 'Daily ADX(14) before the day.', [20, 25 + 1e-9], names(['Under 20, weak', 'weak trend'], ['20 to 25', 'some trend'], ['Over 25, trending', 'strong trend'])),
  daily('vix', 'vix', 'VIX', 'The last close of the VIX index before the day.', [15, 20, 30], names(['Under 15, calm', 'VIX under 15'], ['15 to 20', 'VIX 15 to 20'], ['20 to 30', 'VIX 20 to 30'], ['30 or more, fear', 'VIX over 30'])),
  daily('vol', 'atrRank', 'Volatility', 'Daily range against the 250 sessions before.', [100 / 3, 200 / 3], names(['Low third', 'low volatility'], ['Middle third', 'medium volatility'], ['High third', 'high volatility'])),
  daily('grow', 'grow', 'Range over the last days', 'Average range of the last 5 sessions against the last 20.', [0.85, 1.15], names(['Shrinking, under 0.85', 'days shrinking'], ['Steady', 'days steady'], ['Growing, 1.15 or more', 'days growing'])),
  { id: 'exp', title: 'Range today, up to the entry', note: 'Since 18:00, against the usual range at the same minute of the 20 sessions before.', groups: names(['Contracting, under 0.8', 'contracting'], ['Usual', 'usual range'], ['Expanding, 1.25 or more', 'expanding']), trade: (_, t) => place(t.tag.exp, [0.8, 1.25]) },
  range('pd', 'Previous day', 'The entry against the high and low of the New York session before.', "yesterday's"),
  range('on', 'Overnight range', 'The entry against the high and low from 18:00 to 09:29. Only entries from 09:30.', 'overnight'),
  { id: 'vwap', title: 'VWAP', note: 'The entry against the average traded price since 18:00.', groups: names(['Below VWAP', 'below VWAP'], ['Above VWAP', 'above VWAP']), trade: (_, t) => place(t.tag.vwap, [0]) },
  { id: 'gap', title: 'Opening gap', note: '09:30 open against the previous close. Only entries from 09:30.', groups: names(['Small, under 0.3%', 'small gap'], ['0.3% to 1%', 'medium gap'], ['Large, 1% or more', 'large gap']), trade: (m, t) => place(reading(m, 'gapSize', t), [0.3, 1]) },
  { id: 'weekday', title: 'Weekday', note: 'The trading day, which starts at 18:00 the evening before.', groups: WEEKDAYS.map((name) => ({ name, short: name })), day: (_, d) => week(d), trade: (_, t) => week(t.d) },
]
export const tag = (id: TagId) => TAGS.find((t) => t.id === id)!
/** The tags in the order they are read out: "uptrend, VIX 15 to 20, expanding, above yesterday's high, Tuesday". */
const LINE: TagId[] = ['trend', 'vix', 'exp', 'pd', 'on', 'vwap', 'adx', 'vol', 'grow', 'gap', 'weekday']
export const line = (m: Market, t: Moment, ids = LINE): string[] => ids.flatMap((id) => { const x = tag(id), g = x.trade(m, t); return g === null ? [] : [x.groups[g].short] })
/** Fewer trades than this say nothing. */
export const FEW = 30
