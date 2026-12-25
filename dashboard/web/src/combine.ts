// Other ways to put two strategies on one account. In every way at most one trade is open, and nothing looks at how a trade ends.
import { THIRDS_FROM } from './robust'

export type Leg = { d: string; e: number; x: number; s: number; p: number }
export type Way = { id: string; name: string; note?: string; pick: (a: readonly Leg[], b: readonly Leg[]) => Taken[] }
export type Taken = { t: Leg; w: number }
export type Result = { id: string; name: string; note?: string; n: number; yearly: number; pf: number | null; parts: (number | null)[]; made: number; drop: number; line: number[] }

const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5)
export const NOON = 12 * 60
export function legs(g: { cols: string[]; rows: unknown[][] }, last: string): Leg[] {
  const c = (k: string) => g.cols.indexOf(k), [d, et, xt, s, p] = ['d', 'et', 'xt', 's', 'p'].map(c)
  return g.rows.map((r) => ({ d: r[d] as string, e: min(r[et] as string), x: min(r[xt] as string), s: r[s] as number, p: r[p] as number })).filter((t) => t.d <= last)
}
/** The first signal wins, `a` goes first in the same minute, and a signal is skipped while a trade is open or closed in that minute. */
export function merge(a: readonly Leg[], b: readonly Leg[], wa = 1, wb = 1, keepDay = false): Taken[] {
  const all = [...a.map((t) => ({ t, k: 0 })), ...b.map((t) => ({ t, k: 1 }))].sort((p, q) => (p.t.d < q.t.d ? -1 : p.t.d > q.t.d ? 1 : p.t.e - q.t.e || p.k - q.k)), out: Taken[] = []
  let day = '', end = -1, owner = -1
  for (const { t, k } of all) {
    if (t.d !== day) { day = t.d; end = -1; owner = -1 }
    if (t.e <= end || (keepDay && owner >= 0 && owner !== k)) continue
    out.push({ t, w: k ? wb : wa }); end = t.x; owner = k
  }
  return out
}
export function waysOf(a: string, b: string): Way[] {
  const early = (l: readonly Leg[]) => l.filter((t) => t.e < NOON), late = (l: readonly Leg[]) => l.filter((t) => t.e >= NOON), at = (t: Leg) => `${t.d}|${t.e}|${t.s}`
  return [
    { id: 'first', name: `${a} first`, note: 'yours', pick: (x, y) => merge(x, y) },
    { id: 'second', name: `${b} first`, pick: (x, y) => merge(y, x) },
    { id: 'day', name: 'First to trade keeps the day', note: `${a} first in the same minute`, pick: (x, y) => merge(x, y, 1, 1, true) },
    { id: 'both', name: 'Only when both signal together', note: `same minute and direction, with the exit of ${a}`, pick: (x, y) => { const s = new Set(y.map(at)); return merge(x.filter((t) => s.has(at(t))), []) } },
    { id: 'half-b', name: `${b} at half size`, pick: (x, y) => merge(x, y, 1, 0.5) },
    { id: 'half-a', name: `${a} at half size`, pick: (x, y) => merge(x, y, 0.5, 1) },
    { id: 'am-a', name: `${a} until noon, then ${b}`, pick: (x, y) => merge(early(x), late(y)) },
    { id: 'am-b', name: `${b} until noon, then ${a}`, pick: (x, y) => merge(late(x), early(y)) },
    { id: 'only-a', name: `Only ${a}`, pick: (x) => merge(x, []) },
    { id: 'only-b', name: `Only ${b}`, pick: (_, y) => merge([], y) },
  ]
}
/** Results of one contract worth `unit` dollars a point, after costs. months: the grid of the line. */
export function result(way: Way, taken: readonly Taken[], months: readonly string[], unit: number): Result {
  const won = [0, 0, 0], lost = [0, 0, 0], line = months.map(() => 0)
  let sum = 0, top = 0, drop = 0, m = 0
  for (const { t, w } of taken) {
    const p = t.p * w * unit, k = THIRDS_FROM.findLastIndex((y) => t.d >= y)
    if (p > 0) won[k] += p; else lost[k] -= p
    sum += p; top = Math.max(top, sum); drop = Math.max(drop, top - sum)
    while (months[m] < t.d.slice(0, 7)) { m++; line[m] = line[m - 1] }
    line[m] = sum
  }
  while (++m < months.length) line[m] = line[m - 1]
  const pf = (w: number, l: number) => (l > 0 ? w / l : null), add = (v: number[]) => v.reduce((x, y) => x + y, 0)
  return { id: way.id, name: way.name, note: way.note, n: taken.length, yearly: (taken.length / months.length) * 12, pf: pf(add(won), add(lost)), parts: won.map((w, i) => pf(w, lost[i])), made: sum, drop, line }
}
export function monthsOf(...lists: (readonly Leg[])[]): string[] {
  const first = lists.map((l) => l[0].d).sort()[0].slice(0, 7), last = lists.map((l) => l.at(-1)!.d).sort().at(-1)!.slice(0, 7), out: string[] = []
  for (let y = +first.slice(0, 4), m = +first.slice(5); ; m === 12 ? (y++, (m = 1)) : m++) { const k = `${y}-${String(m).padStart(2, '0')}`; out.push(k); if (k >= last) return out }
}
