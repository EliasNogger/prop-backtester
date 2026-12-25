// Ways to split the trades, worked out from the log itself.
import { clock, minutes, num, span, type LogTrade } from './stat-log'

/** group: for each trade the number of its name, or -1 when it has none. */
export type Split = { title: string; names: string[]; group: number[]; note?: string }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const byName = (title: string, trades: LogTrade[], names: string[], of: (t: LogTrade) => string): Split => ({ title, names, group: trades.map((t) => names.indexOf(of(t))) })

/** Three equally large groups by a value; fewer when many trades share the same one. */
function thirds(title: string, trades: LogTrade[], of: (t: LogTrade) => number | null, name: (v: number) => string, note?: string): Split | null {
  const v = trades.map(of), s = v.filter((x) => x !== null).sort((a, b) => a - b)
  if (s.length < 9) return null
  const cuts = [...new Set([s[Math.floor(s.length / 3)], s[Math.floor((s.length * 2) / 3)]])].filter((c) => c > s[0])
  if (!cuts.length) return null
  const names = [`under ${name(cuts[0])}`, ...(cuts[1] === undefined ? [] : [`${name(cuts[0])} to ${name(cuts[1])}`]), `${name(cuts.at(-1)!)} or more`]
  return { title, names, group: v.map((x) => (x === null ? -1 : cuts.filter((c) => x >= c).length)), note }
}
/** `market`: NQ's volatility and trend over the 20 sessions before each day. `own`: entry times at which the strategy's own notes split the day, else quarters. */
export function splits(trades: LogTrade[], hasStop: boolean, market: [string, number, number][] | null, code: string, own: string[] | null): Split[] {
  const at = trades.map((t) => t.at).sort((a, b) => a - b), cuts = own ? own.map(minutes).filter((c) => c > at[0] && c <= at.at(-1)!) : [...new Set([1, 2, 3].map((k) => at[Math.floor((at.length * k) / 4)]))].filter((c) => c > at[0])
  const slot = trades.map((t) => cuts.filter((c) => t.at >= c).length)
  const times = Array.from({ length: cuts.length + 1 }, (_, i) => { const x = trades.filter((_, j) => slot[j] === i).map((t) => t.at), a = Math.min(...x), b = Math.max(...x); return !x.length ? '' : a === b ? clock(a) : `${clock(a)} to ${clock(b)}` })
  const before = new Map(market?.map((m) => [m[0], m])), list = market?.map((m) => m[0]) ?? []
  // A trade on a day without a session looks at the next one. The first 20 sessions have nothing before them.
  const known = (d: string) => (d < list[0] ? undefined : before.get(d) ?? before.get(list.find((x) => x > d) ?? ''))
  const seen = new Map([...new Set(trades.map((t) => t.d))].map((d) => [d, known(d)]))
  const years = [...new Set(trades.map((t) => t.d.slice(0, 4)))]
  const all: (Split | null | false)[] = [
    byName('Side', trades, ['Long', 'Short'], (t) => (t.s > 0 ? 'Long' : 'Short')),
    byName('Weekday', trades, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], (t) => ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', ''][new Date(t.d + 'T12:00Z').getUTCDay()]),
    { title: 'Entered at', names: times, group: slot },
    byName('Closed by', trades, [...new Set(trades.map((t) => t.why))].sort(), (t) => t.why),
    hasStop && thirds('Size of stop', trades, (t) => t.loss, (v) => `${num(v, v < 10 ? 1 : 0)} pts`, 'Points from the entry to the starting stop'),
    thirds('Time held', trades, (t) => t.held, span, 'Known only afterwards'),
    thirds('Contracts', trades, (t) => t.q, (v) => String(Number(v.toFixed(2))), 'In micros'),
    market && thirds(`${code} volatility before`, trades, (t) => seen.get(t.d)?.[1] ?? null, (v) => `${(v * 100).toFixed(0)}%`, 'A year, from the 20 sessions before the trade'),
    market && { title: `${code} trend before`, names: ['Rising', 'Falling'], group: trades.map((t) => { const m = seen.get(t.d); return m ? (m[2] > 0 ? 0 : 1) : -1 }), note: 'Over the 20 sessions before the trade' },
    byName('Month', trades, MONTHS, (t) => MONTHS[Number(t.d.slice(5, 7)) - 1]),
    years.length > 1 && byName('Year', trades, years, (t) => t.d.slice(0, 4)),
  ]
  return all.filter((x): x is Split => !!x && new Set(x.group.filter((g) => g >= 0)).size > 1)
}

/** The shortest blocks that leave at most 14 of them, or the exact times when there are few. */
export function slotWidth(trades: LogTrade[]) {
  const at = [...new Set(trades.map((t) => t.at))]
  return [1, 5, 15, 30, 60, 120].find((u) => new Set(at.map((v) => Math.floor(v / u))).size <= 14) ?? 240
}
export function timeSlots(trades: LogTrade[], width: number) {
  const m = new Map<number, LogTrade[]>()
  for (const t of trades) { const k = Math.floor(t.at / width) * width; if (m.has(k)) m.get(k)!.push(t); else m.set(k, [t]) }
  return [...m].sort((a, b) => a[0] - b[0]).map(([k, list]) => ({ name: clock(k), at: k, list }))
}
