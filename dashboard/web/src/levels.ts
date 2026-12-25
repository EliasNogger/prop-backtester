// The levels the trade tags are read against, on the chart: which days are asked for and where their lines go. Only known values, none before it was known.
export type Day = { d: string; start: number; pdh: number | null; pdl: number | null; onh: number | null; onl: number | null; vwap: (number | null)[] }
export type Kind = 'pdh' | 'pdl' | 'onh' | 'onl' | 'vwap'
export type Point = { time: number; price: number }
export type Level = { kind: Kind; points: Point[] }

/** Seconds after 18:00, where a trading day starts. */
export const OPEN = 930 * 60, CLOSE = 1320 * 60, END = 1380 * 60
/** More trading days than this in view, and nothing is drawn. */
export const MOST = 10
/** The most seconds in view worth asking about: ten trading days take two weeks, or a little more over holidays. */
export const WIDEST = 17 * 86400

// Blocks of 8 weeks, at most 40 trading days: the server gives at most 45.
const BLOCK = 56, date = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10)
export function blocks(from: number, to: number) {
  const a = Math.floor(from / 86400 / BLOCK), z = Math.floor((to / 86400 + 1) / BLOCK)
  return Array.from({ length: z - a + 1 }, (_, i) => a + i)
}
export const span = (k: number) => ({ a: date(k * BLOCK), z: date((k + 1) * BLOCK - 1) })

/** Each block is asked for once. One that failed is asked for again next time. */
export function store(get: (a: string, z: string) => Promise<Day[]>) {
  const had = new Map<number, Promise<Day[]>>()
  return async (from: number, to: number) => {
    const all = await Promise.all(blocks(from, to).map((k) => {
      let p = had.get(k)
      if (!p) {
        const { a, z } = span(k)
        had.set(k, (p = get(a, z).catch(() => { had.delete(k); return [] })))
      }
      return p
    }))
    return all.flat().filter((d) => d.start < to && d.start + END > from)
  }
}

/** The days that have candles in view. times: the starts of the candles, in order. */
export const inView = (days: Day[], times: number[], from: number, to: number) => days.filter((d) => times.some((t) => t >= Math.max(from, d.start) && t <= to && t < d.start + END))

/** The lines of one day, on the candles there are. Yesterday's range from the first candle to 16:00, the night's from 09:30 to 16:00, VWAP all day, as it was when each candle began. */
export function lines(day: Day, times: number[]): Level[] {
  const all = times.filter((t) => t >= day.start && t < day.start + END), own = all.filter((t) => t < day.start + CLOSE), late = own.filter((t) => t >= day.start + OPEN), out: Level[] = []
  const flat = (kind: Kind, price: number | null, on: number[]) => {
    if (price !== null && on.length > 1) out.push({ kind, points: [{ time: on[0], price }, { time: on[on.length - 1], price }] })
  }
  flat('pdh', day.pdh, own); flat('pdl', day.pdl, own); flat('onh', day.onh, late); flat('onl', day.onl, late)
  // One line per stretch of known values, a point every 5 minutes at most.
  let run: Point[] = []
  const cut = () => { if (run.length > 1) out.push({ kind: 'vwap', points: run }); run = [] }
  for (const t of all) {
    if ((t - day.start) % 300) continue
    const price = day.vwap[(t - day.start) / 300] ?? null
    if (price === null) cut(); else run.push({ time: t, price })
  }
  cut()
  return out
}

export const NAMES: Record<Kind, string> = { pdh: 'Prev. high', pdl: 'Prev. low', onh: 'Night high', onl: 'Night low', vwap: 'VWAP' }
/** A label at the right end of each line, or at until, a candle's time, where the line goes on past the picture. Levels closer than gap, in price, share one. */
export function labels(all: Level[], gap: number, until = Infinity) {
  const ends = new Map<Kind, Point>()
  for (const l of all) {
    const last = l.points[l.points.length - 1], seen = [...l.points].reverse().find((p) => p.time <= until)
    if (!seen) continue
    // A flat line has only its two ends, so its label goes to the edge itself.
    ends.set(l.kind, l.kind !== 'vwap' && last.time > until && until > l.points[0].time ? { time: until, price: last.price } : seen)
  }
  const out: { time: number; price: number; names: string[] }[] = []
  for (const [kind, p] of [...ends].sort((a, b) => b[1].price - a[1].price)) {
    const above = out[out.length - 1]
    if (above && above.price - p.price < gap) above.names.push(NAMES[kind])
    else out.push({ ...p, names: [NAMES[kind]] })
  }
  return out.map((x) => ({ time: x.time, price: x.price, text: x.names.join(' / ') }))
}
