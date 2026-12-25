// The Today page: which past days were like the coming one, and what each strategy did on them.
import { market, type Daily, type Features, type Next } from './filter-core'
import { tag, TAGS, type TagId } from './tags'

/** [day, trades, won dollars, lost dollars], 1 micro contract after the log's normal costs. */
export type Day = [string, number, number, number]
export type TodayData = { next: Next; days: Record<string, Day[]> }
/** pf: null without a losing day. avg: dollars a trade. days: days with a trade. */
export type Sum = { n: number; days: number; pf: number | null; avg: number | null }

/** The tags that are known before a day starts. */
export const DAY_TAGS = TAGS.filter((t) => t.day)
/** Each day tag's group on the coming day, null when it is not known. */
export function comingGroups(f: Features, next: Next) {
  const m = market({ ...f, next })
  return Object.fromEntries(DAY_TAGS.map((t) => [t.id, t.day!(m, next.d)])) as Partial<Record<TagId, number | null>>
}
/** The past days (before the coming one) on which every chosen tag had the same group as the coming day. */
export function likeDays(f: Features, next: Next, ids: TagId[]) {
  const m = market({ ...f, next }), past = f.d.filter((d) => d < next.d)
  const want = ids.map((id) => [tag(id), tag(id).day!(m, next.d)] as const)
  const like = past.filter((d) => want.every(([t, g]) => g !== null && t.day!(m, d) === g))
  return { past, like }
}
function sum(rows: Day[]): Sum {
  let n = 0, won = 0, lost = 0
  for (const r of rows) { n += r[1]; won += r[2]; lost += r[3] }
  return { n, days: rows.length, pf: lost ? won / lost : null, avg: n ? (won - lost) / n : null }
}
/** One strategy: all its days and the days like the coming one. share: of the like days within its first and last day, those it traded. */
export function record(days: Day[], like: string[], [first, last]: [string, string], before: string) {
  const all = days.filter((r) => r[0] < before), set = new Set(like), on = all.filter((r) => set.has(r[0]))
  const open = like.filter((d) => d >= first && d <= last).length
  const traded = on.filter((r) => r[0] >= first && r[0] <= last).length
  return { all: sum(all), like: sum(on), open, share: open ? traded / open : null }
}

/** The readings that get a distribution strip, with the width of one bar. Every group limit is a whole number of bars. */
export const STRIPS = { trend: ['ma50', 1], adx: ['adx', 1], vix: ['vix', 1], vol: ['atrRank', 100 / 30], grow: ['grow', 0.05] } as const satisfies Partial<Record<TagId, readonly [Daily, number]>>
export type StripId = keyof typeof STRIPS
const round = (v: number) => Math.round(v * 1e6) / 1e6 || 0
/** A tag's group for any value of its reading, asked of the tag itself. */
export const groupOf = (id: TagId, v: number) => tag(id).day!({ days: [], at: () => v }, '')!
/** The values where one group ends and the next begins, found by halving, so tags.ts stays the only place that holds them. */
export const limits = (id: TagId) => tag(id).groups.slice(1).map((_, i) => {
  let lo = -1000, hi = 1000
  while (hi - lo > 1e-10) { const mid = (lo + hi) / 2; if (groupOf(id, mid) > i) hi = mid; else lo = mid }
  return round(hi)
})
/** Where the coming day's reading sits among all past days with a known one; null when it is not known.
 * The strip runs from about the 0.5th to the 99.5th percentile (from, to); the end bars also hold everything beyond. */
export function standing(f: Features, next: Next, id: StripId) {
  const [key, step] = STRIPS[id], value = next[key]
  if (value === null) return null
  const past: number[] = []
  let since = ''
  f.d.forEach((d, i) => { const v = f[key][i]; if (d < next.d && v !== null) { past.push(v); since ||= d.slice(0, 4) } })
  if (!past.length) return null
  past.sort((a, b) => a - b)
  const at = (q: number) => past[Math.round(q * (past.length - 1))]
  // A rank has its own ends.
  const first = id === 'vol' ? 0 : Math.floor(at(0.005) / step)
  const count = Math.max(1, (id === 'vol' ? 30 : Math.ceil(at(0.995) / step)) - first)
  const from = round(first * step), to = round((first + count) * step)
  const bars = Array.from({ length: count }, (_, i) => ({ from: round((first + i) * step), to: round((first + i + 1) * step), n: 0 }))
  const bar = (v: number) => { let i = 0; while (i < count - 1 && v >= bars[i].to) i++; return i }
  for (const v of past) bars[bar(v)].n++
  return { value, days: past.length, below: past.filter((v) => v < value).length, min: past[0], max: past[past.length - 1], since, from, to, bars, bar: bar(value), group: groupOf(id, value), limits: limits(id) }
}
export type Standing = NonNullable<ReturnType<typeof standing>>
/** The sentence under a strip. Only days strictly below count; rounding never claims all or none. */
export function sentence(id: StripId, { below, days, since }: Standing) {
  const pc = Math.round((below / days) * 100)
  const share = below === 0 ? 'no day' : below === days ? 'every day' : pc === 0 ? 'fewer than 1% of days' : pc === 100 ? 'nearly every day' : `${pc}% of days`
  // A rank is a comparison already, so it is the rank that is called lower, not the day.
  if (id === 'vol') return `${share[0].toUpperCase()}${share.slice(1)} since ${since} had a lower rank`
  return below === 0 ? `No day since ${since} was lower` : `Higher than ${share} since ${since}`
}
