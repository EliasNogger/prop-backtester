// Market readings per trade, filters on them, and what the kept trades did: on the $100,000 account here, on a prop plan with the project's own calculation.
import type { Plan, StrategyInfo, Period } from './app'
import { openCalc, type Files, type Job } from './finder-core'

/** cache/features.json. between: the same for US holidays with a short futures session, which are not counted as trading days. One entry per trading day, each reading known before an entry of that day (the gap from 09:30). */
export type Features = { d: string[]; oldEnd: string; estimated: string[]; next: Next; between: Record<string, Record<Exclude<Daily, 'gap'>, number | null>> } & Record<Daily, (number | null)[]>
export type Daily = 'adx' | 'er10' | 'er20' | 'atr' | 'atrRank' | 'ret' | 'ma50' | 'gap' | 'vix' | 'grow'
/** The first day that has no prices yet. last: the day before it, with its high, low and close from 09:30 to 16:00. vixDay: the day of the VIX close. */
export type Next = { d: string; last: string; vixDay: string | null; high: number; low: number; close: number; contract: string } & Record<Exclude<Daily, 'gap'>, number | null>
export type Market = { days: string[]; at: (d: string, k: Daily) => number | null }
export function market(f: Features): Market {
  const row = new Map(f.d.map((d, i) => [d, i]))
  return { days: f.d, at: (d, k) => { const i = row.get(d); return i !== undefined ? f[k][i] : k === 'gap' ? null : d === f.next.d ? f.next[k] : f.between[d]?.[k] ?? null } }
}

/** What was known at the minute of the entry (tags.py). exp: range so far against the usual one. pd and on: above (1), between (0) or below (-1) the high and low of the New York session before, or of the night. vwap: % from the average traded price. */
export type AtEntry = { exp: number | null; pd: number | null; on: number | null; vwap: number | null }
export type TagFile = { n: number[] } & Record<keyof AtEntry, (number | null)[]>
export type Trade = { n: number; d: string; et: string; xt: string; s: number; ep: number; xp: number; p: number; w: number; sp: number; tag: AtEntry }
export const atEntry = (f: TagFile) => new Map(f.n.map((n, i): [number, AtEntry] => [n, { exp: f.exp[i], pd: f.pd[i], on: f.on[i], vwap: f.vwap[i] }]))
const UNKNOWN: AtEntry = { exp: null, pd: null, on: null, vwap: null }
export const tradesOf = (g: { cols: string[]; rows: unknown[][] }, f?: TagFile): Trade[] => {
  const tags = f && atEntry(f)
  const at = ['n', 'd', 'et', 'xt', 's', 'ep', 'xp', 'p', 'w', 'sp'].map((c) => [c, g.cols.indexOf(c)] as const)
  return g.rows.map((r) => { const t = Object.fromEntries(at.map(([c, i]) => [c, r[i]])) as unknown as Trade; t.tag = tags?.get(t.n) ?? UNKNOWN; return t })
}
/** Minutes of a time within the trading day, which starts at 18:00 the evening before. */
export const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) - (h >= '18:00' ? 1440 : 0)
export const clock = (m: number) => { const v = (m + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}` }
export const weekday = (d: string) => new Date(d + 'T12:00Z').getUTCDay()
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

export type NumberId = 'adx' | 'er10' | 'er20' | 'atr' | 'atrRank' | 'ret' | 'ma50' | 'gapSize' | 'gap' | 'vix' | 'grow' | 'exp' | 'vwap' | 'time'
export type SetId = 'weekday' | 'side' | 'pd' | 'on'
/** at: the value first shown. step: between the neighbouring values of the table. fine: between the points of the graph. */
export const NUMBERS: Record<NumberId, { name: string; short: string; at: number; step: number; fine: number }> = {
  adx: { name: 'Trend strength: daily ADX(14)', short: 'ADX', at: 25, step: 2.5, fine: 1 },
  er10: { name: 'Efficiency ratio, 10 days', short: 'ER(10)', at: 0.3, step: 0.05, fine: 0.025 },
  er20: { name: 'Efficiency ratio, 20 days', short: 'ER(20)', at: 0.3, step: 0.05, fine: 0.025 },
  atr: { name: 'Volatility: ATR(14), % of price', short: 'ATR %', at: 1.5, step: 0.25, fine: 0.1 },
  atrRank: { name: 'Volatility rank against 250 sessions', short: 'ATR rank', at: 30, step: 10, fine: 5 },
  ret: { name: "Previous day's return, %", short: 'Previous day %', at: 0, step: 0.5, fine: 0.25 },
  ma50: { name: 'Close against its 50-day average, %', short: 'From 50-day %', at: 0, step: 1, fine: 0.5 },
  gapSize: { name: 'Opening gap, size in %', short: 'Gap size %', at: 0.3, step: 0.1, fine: 0.05 },
  gap: { name: 'Opening gap, up or down, %', short: 'Gap %', at: 0, step: 0.25, fine: 0.1 },
  vix: { name: 'VIX, last close before the day', short: 'VIX', at: 20, step: 2.5, fine: 1 },
  grow: { name: 'Range of the last 5 days against the last 20', short: '5-day range', at: 1, step: 0.1, fine: 0.05 },
  exp: { name: 'Range so far against the usual at that minute', short: 'Range so far', at: 1, step: 0.25, fine: 0.1 },
  vwap: { name: 'Price against VWAP since 18:00, %', short: 'From VWAP %', at: 0, step: 0.1, fine: 0.05 },
  time: { name: 'Entry time, New York', short: 'Entry', at: 660, step: 30, fine: 30 },
}
export type Filter = { id: NumberId; dir: 'above' | 'below'; at: number } | { id: SetId; keep: number[] }

/** A reading as it was known when the trade was entered. null: not known then. */
export function reading(m: Market, id: NumberId, t: Pick<Trade, 'd' | 'et' | 'tag'>): number | null {
  if (id === 'exp' || id === 'vwap') return t.tag[id]
  if (id === 'time') return minutes(t.et)
  if (id === 'gap' || id === 'gapSize') {
    const v = t.et >= '09:30' && t.et < '18:00' ? m.at(t.d, 'gap') : null
    return v === null || id === 'gap' ? v : Math.abs(v)
  }
  return m.at(t.d, id)
}
/** unknown: the filter cannot say, so the trade is still taken. */
export function judge(m: Market, f: Filter, t: Pick<Trade, 'd' | 'et' | 's' | 'tag'>): 'keep' | 'drop' | 'unknown' {
  if ('keep' in f && (f.id === 'pd' || f.id === 'on')) { const v = t.tag[f.id]; return v === null ? 'unknown' : f.keep.includes(v) ? 'keep' : 'drop' }
  if ('keep' in f) return f.keep.includes(f.id === 'side' ? (t.s > 0 ? 1 : -1) : weekday(t.d)) ? 'keep' : 'drop'
  const v = reading(m, f.id, t)
  if (v === null) return 'unknown'
  // Entry time: "from" includes the time itself.
  return (f.dir === 'above' ? (f.id === 'time' ? v >= f.at : v > f.at) : v < f.at) ? 'keep' : 'drop'
}
const num = (v: number) => String(Number(v.toFixed(3))).replace('-', '−')
export function ruleName(f: Filter): string {
  if ('keep' in f && (f.id === 'pd' || f.id === 'on')) return `${f.id === 'pd' ? "Previous day's range" : 'Overnight range'}: ${([[1, 'above'], [0, 'inside'], [-1, 'below']] as const).filter(([k]) => f.keep.includes(k)).map(([, n]) => n).join(' or ') || 'no trades'}`
  if ('keep' in f) {
    const names = f.keep.map((k) => (f.id === 'side' ? (k > 0 ? 'Long' : 'Short') : WEEKDAYS[k - 1].slice(0, 3)))
    return f.id === 'side' ? (names.length === 1 ? `${names[0]} only` : names.length ? 'Long and short' : 'No trades') : names.join(', ') || 'No days'
  }
  return f.id === 'time' ? `Entry ${f.dir === 'above' ? 'from' : 'before'} ${clock(f.at)}` : `${NUMBERS[f.id].short} ${f.dir} ${num(f.at)}`
}

// ---------------------------------------------------------------- the $100,000 account
/** Dollars of one trade at a fixed size, costs as the server's account() counts them. Risk-per-trade sizes depend on the balance, so those count one full contract. */
export function dollars(info: StrategyInfo, set: { sz: string; risk: string; slip: string }) {
  const u = info.unit as StrategyInfo["unit"] & { mx: number }, fixed = set.risk === '0' && set.sz[0] !== 'R', sz = fixed ? set.sz : 'N1', full = sz[0] === 'N'
  const q = full ? 10 * Number(sz.slice(1)) : Number(sz), mx = full ? 0 : (u as { mx?: number }).mx ?? 0, slip = Number(set.slip) * u.slip
  return { fixed, sz, of: (t: Trade) => (t.p - mx * t.w - slip * t.sp) * u.up * q }
}
/** The stretches of years that do not overlap. */
export function basePeriods(info: StrategyInfo): Period[] {
  const base = info.periods.filter((p) => !p.all && !p.combo).sort((a, b) => (a.from! < b.from! ? -1 : 1))
  return base.length ? base : info.periods.slice(0, 1)
}
/** First and last day a period really covers. */
export function span(info: StrategyInfo, p: Period): [string, string] {
  const a = p.all ? info.first : p.begin ?? p.from ?? info.first, z = p.to && p.to < info.end ? p.to : info.end
  return [a, z]
}
export const inPeriod = (p: Period, d: string) => !!p.all || (d >= p.from! && d <= p.to!)

export type Stats = { n: number; won: number | null; pf: number | null; avg: number | null; net: number; drop: number; gap: number; tpy: number }
const dayNo = (d: string) => Date.parse(d) / 864e5
/** trades in the order of the log. a to z: the days the period covers, for trades a year and the longest pause. */
export function stats(trades: { d: string; v: number }[], [a, z]: [string, string]): Stats {
  let up = 0, down = 0, won = 0, net = 0, peak = 0, drop = 0, gap = 0, last = dayNo(a)
  for (const { d, v } of trades) {
    if (v > 0) { up += v; won++ } else down -= v
    net += v; peak = Math.max(peak, net); drop = Math.min(drop, net - peak)
    gap = Math.max(gap, dayNo(d) - last); last = Math.max(last, dayNo(d))
  }
  const n = trades.length
  return { n, won: n ? won / n : null, pf: down ? up / down : null, avg: n ? net / n : null, net, drop, gap: Math.max(gap, dayNo(z) - last), tpy: n / ((dayNo(z) - dayNo(a) + 1) / 365.25) }
}

// ---------------------------------------------------------------- one filter on one strategy
export type Valued = Trade & { v: number }
export const valued = (info: StrategyInfo, set: { sz: string; risk: string; slip: string }, trades: Trade[]): Valued[] => { const d = dollars(info, set); return trades.map((t) => ({ ...t, v: d.of(t) })) }
export function statsIn(trades: Valued[], info: StrategyInfo, p: Period): Stats {
  return stats(trades.filter((t) => inPeriod(p, t.d)), span(info, p))
}
/** All the separate periods taken together. */
export function overall(trades: Valued[], info: StrategyInfo): Stats {
  const B = basePeriods(info)
  return stats(trades.filter((t) => B.some((p) => inPeriod(p, t.d))), [span(info, B[0])[0], span(info, B[B.length - 1])[1]])
}

/** Plain sentences on whether the filter does anything. */
export function verdict(m: Market, f: Filter, trades: Valued[], info: StrategyInfo, chosen: Period) {
  const kept: Valued[] = [], removed: Valued[] = []
  let unknown = 0
  for (const t of trades) {
    const j = judge(m, f, t)
    if (j === 'drop') removed.push(t)
    else kept.push(t)
    if (j === 'unknown' && inPeriod(chosen, t.d)) unknown++
  }
  const lines: { text: string; strong?: boolean }[] = [], B = basePeriods(info)
  const per = B.map((p) => ({ p, all: statsIn(trades, info, p), kept: statsIn(kept, info, p), out: statsIn(removed, info, p) }))
  const judged = per.filter((x) => x.kept.n >= 20 && x.out.n > 0 && x.kept.pf !== null && x.all.pf !== null)
  const better = judged.filter((x) => x.kept.pf! > x.all.pf! + 0.02), worse = judged.filter((x) => x.kept.pf! < x.all.pf! - 0.02)
  const total = overall(kept, info).n, gone = overall(removed, info), names = (x: typeof per) => x.map((y) => y.p.name.split(',')[0]).join(', ').replace(/, ([^,]*)$/, ' and $1')
  if (!gone.n) lines.push({ text: 'This rule removes no trade, so it changes nothing.', strong: true })
  else if (!judged.length) lines.push({ text: 'No period keeps at least 20 trades and loses some, so the periods cannot be compared.', strong: true })
  else if (judged.length === 1 && B.length > 1) lines.push({ text: `Only ${names(judged)} has enough trades to compare, so one period is all there is to go on.`, strong: true })
  else if (better.length === judged.length) lines.push({ text: B.length === 1 ? 'Higher profit factor with the filter. There is only one period, so nothing confirms it.' : `Higher profit factor with the filter in all ${judged.length} periods that can be compared.`, strong: true })
  else if (better.length === 1) lines.push({ text: `It only helps in one period (${names(better)}). That can easily be luck.`, strong: true })
  else if (better.length) lines.push({ text: `Mixed: it helps in ${better.length} of ${judged.length} periods (${names(better)})${worse.length ? ` and hurts in ${names(worse)}` : ''}.`, strong: true })
  else lines.push({ text: `It does not raise the profit factor in any period${worse.length ? `, and lowers it in ${names(worse)}` : ''}.`, strong: true })
  if (total < 100) lines.push({ text: `It leaves only ${total} trades in all periods together. Under about 100 is too few to judge.`, strong: true })
  if (gone.n && gone.pf !== null) lines.push({ text: gone.pf < 1 ? `The ${gone.n.toLocaleString('en-US')} removed trades lost money (profit factor ${gone.pf.toFixed(2)}).` : `The ${gone.n.toLocaleString('en-US')} removed trades still made money (profit factor ${gone.pf.toFixed(2)}).` })
  if (unknown) lines.push({ text: `${unknown.toLocaleString('en-US')} trades in ${chosen.name.split(',')[0]} were entered when the reading was not known. They are taken as usual, the filter cannot touch them.` })
  return { kept, removed, unknown, lines }
}

/** Points for the graph of profit factor against the threshold: the usual values at the strategy's entries. */
export function thresholds(m: Market, id: NumberId, trades: Trade[]): number[] {
  const v = trades.map((t) => reading(m, id, t)).filter((x): x is number => x !== null).sort((a, b) => a - b)
  if (!v.length) return []
  let step = NUMBERS[id].fine
  const lo = v[Math.floor(v.length * 0.03)], hi = v[Math.floor(v.length * 0.97)]
  while ((hi - lo) / step > 48) step *= 2
  const a = Math.floor(lo / step), z = Math.ceil(hi / step)
  return Array.from({ length: z - a + 1 }, (_, i) => Number(((a + i) * step).toFixed(6)))
}

// ---------------------------------------------------------------- the prop plan
export type PropSet = { per: string; sz: string; slip: string; stop: string; rk: string; fz: string; path: 's' | 'c'; fee: 's' | 'n'; when: string }
export type Prop = { pass: number; days: number | null; mid: number | null; lost: number | null }
// The same figures as one Part of finder-core's scan.
const PART = `(s=>{const D=daysOf(s);if(D.length<5)return null;const e=econ(s),E=D.map((_,i)=>run(D,i)),w=E.filter(a=>a.end=='pass'),L=w.map(a=>a.path.length-1).sort((a,b)=>a-b);
return{pass:w.length/E.length,days:L.length?(L[L.length>>1]+L[(L.length-1)>>1])/2:null,mid:e.Y.length?e.mid:null,lost:e.Y.length?e.lost:null}})`
/** The calculation's own trades do not carry the readings at the entry, so they are looked up by this key. */
export const entryKey = (t: Pick<Trade, 'd' | 'et' | 's' | 'ep'>) => [t.d, t.et, t.s, t.ep].join('|')
export const entryTags = (trades: Trade[]) => new Map(trades.map((t) => [entryKey(t), t.tag]))
/** The strategy on a plan with only the trades the filter keeps. null filter: all of them. tags: from entryTags, for the filters that look at the entry. */
export function propOf(files: Files, plan: Plan, job: Job, set: PropSet, f: Filter | null, m: Market | null, tags?: Map<string, AtEntry>): Prop | null {
  const ask = openCalc(files, job.s, plan, job)
  if (f) (ask('(k=>{TR=TR.filter(k)})') as (k: (t: Trade) => boolean) => void)((t) => judge(m!, f, { ...t, tag: tags?.get(entryKey(t)) ?? UNKNOWN }) !== 'drop')
  return (ask(PART) as (s: PropSet) => Prop | null)(set)
}
