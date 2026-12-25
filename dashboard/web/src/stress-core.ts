// The Stress test page: the same strategy when reality is worse than the backtest. The trades of a private copy of the calculation
// are changed before size, daily limit, cut winners, news rule and account rules see them, so all of those react to the worse trades.
import { openCalc, type Files, type Job } from './finder-core'
import type { Plan } from './app'

/** One trade as design/log.js keeps it: points of one full contract, w of them used. p: result after the log's costs. */
export type Trade = { n: number; d: string; et: string; xt: string; s: number; ep: number; xp: number; p: number; al: number; mae: number | null; mfe: number | null; w: number; why: string; /** dashboard/ways.py: [best so far, lowest after it, minute] while the trade was open. */ way?: number[][] }
/** dashboard/late_exits.py: exits done by hand, per minute late [move, worst, best], and the fills near a big release. */
export type Late = { missing?: string; checked?: boolean; near?: Record<string, number[]>; hand?: Record<string, number[][] | null> }
export type Id = 'base' | 'edge25' | 'edge50' | 'missed' | 'best' | 'losses' | 'tick1' | 'tick2' | 'stops' | 'open' | 'news' | 'late1' | 'late2' | 'late5' | 'all'
export const GROUPS: { title: string; rows: [Id, string][] }[] = [
  { title: '', rows: [['base', 'As set now']] },
  { title: 'Weaker strategy', rows: [['edge25', 'A quarter of the edge gone'], ['edge50', 'Half of the edge gone'], ['missed', '1 trade in 10 missed'], ['best', 'Best 5% of days missing'], ['losses', 'Losses 10% bigger']] },
  { title: 'Worse fills', rows: [['tick1', '1 extra tick on every fill'], ['tick2', '2 extra ticks on every fill'], ['stops', '4 extra ticks on stop exits'], ['open', '4 extra ticks on entries 9:30 to 9:35'], ['news', '8 extra ticks within 5 minutes of a big release'], ['late1', 'Exits by hand 1 minute late'], ['late2', 'Exits by hand 2 minutes late'], ['late5', 'Exits by hand 5 minutes late']] },
  { title: 'All at once', rows: [['all', 'Half the edge gone, 1 extra tick, 1 in 10 missed']] },
]
export const NAMES = Object.fromEntries(GROUPS.flatMap((g) => g.rows)) as Record<Id, string>
export const IDS = GROUPS.flatMap((g) => g.rows.map((r) => r[0]))
/** Random draws for the rows with missed trades. The middle one of each figure is shown. */
export const DRAWS = 9

/** What the changes need to know. cost: points the sidebar's slippage and the plan's own fee take off a trade. flat: the plan's closing time. */
export type Context = { inPer: (d: string) => boolean; cost: (t: Trade) => number; tick: number; why: boolean; limit: string | null; flat: string | null; late: Late | null }
const minute = (h: string) => { const m = Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)); return m >= 1080 ? m - 1080 : m + 360 }
/** Worse by `entry` points from the fill on, and by `exit` points at the close only. */
const worse = (t: Trade, entry: number, exit = 0): Trade => ({ ...t, p: t.p - entry - exit, al: t.al - entry, mae: t.mae == null ? null : t.mae - entry, mfe: t.mfe == null ? null : t.mfe - entry,
  ...(t.way && entry ? { way: t.way.map(([h, l, m]) => [h - entry, l - entry, m]) } : {}) })
/** The way of the trade with the minutes of a late exit added: its furthest points against and for, and where it ended. */
function longer(way: number[][], against: number, for_: number, end: number) {
  const [h, l, m] = way[way.length - 1], out = [...way.slice(0, -1), [h, Math.min(l, against), m]]
  return for_ > h ? [...out, [for_, Math.min(for_, end), m]] : out
}

function extra(trades: Trade[], c: Context, ticks: number, fills: (t: Trade) => [boolean, boolean]) {
  let touched = 0
  const out = trades.map((t) => {
    if (!c.inPer(t.d)) return t
    const [a, b] = fills(t), d = ticks * c.tick * t.w, entry = a ? d : 0, exit = b && !(t.why && t.why === c.limit) ? d : 0 // a limit order does not slip
    if (!entry && !exit) return t
    touched++
    return worse(t, entry, exit)
  })
  return { trades: out, touched }
}
function edge(trades: Trade[], c: Context, share: number) {
  const own = trades.filter((t) => c.inPer(t.d)), mean = own.reduce((a, t) => a + t.p - c.cost(t), 0) / own.reduce((a, t) => a + t.w, 0)
  if (!(mean > 0)) return 'the average trade wins nothing to take away'
  return { trades: trades.map((t) => (c.inPer(t.d) ? worse(t, share * mean * t.w) : t)), touched: own.length }
}
function missed(trades: Trade[], c: Context, seed: number) {
  const own = trades.flatMap((t, i) => (c.inPer(t.d) ? [i] : [])), k = Math.round(own.length / 10)
  let z = seed * 1009 + 7
  for (let i = 0; i < k; i++) {
    z = (z * 48271) % 2147483647
    const j = i + Math.floor((z / 2147483647) * (own.length - i))
    ;[own[i], own[j]] = [own[j], own[i]]
  }
  const out = new Set(own.slice(0, k))
  return { trades: trades.filter((_, i) => !out.has(i)), touched: k }
}
function best(trades: Trade[], c: Context) {
  const days = new Map<string, number>()
  for (const t of trades) if (c.inPer(t.d)) days.set(t.d, (days.get(t.d) ?? 0) + t.p - c.cost(t))
  const out = new Set([...days].sort((a, b) => b[1] - a[1]).slice(0, Math.max(1, Math.round(days.size / 20))).map(([d]) => d))
  const left = trades.filter((t) => !out.has(t.d))
  return { trades: left, touched: trades.length - left.length }
}
function late(trades: Trade[], c: Context, minutes: number) {
  const L = c.late
  if (!L?.hand) return L?.missing ?? 'the prices for this have not been read yet'
  if (!c.why) return 'the exit reason is not in the log'
  if (trades.some((t) => c.inPer(t.d) && !t.xt)) return 'the exit time is not in the log'
  const flat = c.flat ? minute(c.flat) : null
  let touched = 0, unpriced = 0, closed = 0
  const out = trades.map((t) => {
    const moves = L.hand![t.n]
    if (!c.inPer(t.d) || moves === undefined) return t
    if (moves === null) { unpriced++; return t }
    const out = minute(t.xt), k = Math.min(minutes, flat !== null && out <= flat ? flat - out : minutes)
    if (k <= 0) { closed++; return t }
    touched++
    const [move, low, high] = moves[k - 1], gross = t.s * (t.xp - t.ep), p = t.p + move * t.w
    const mae = t.mae == null ? null : Math.min(t.mae, (gross + low) * t.w)
    const way = t.way && { way: longer(t.way, gross + low, gross + high, gross + move) }
    return { ...t, ...way, p, xp: t.xp + t.s * move, mae, al: mae == null ? Math.min(t.al, p) : t.al + mae - t.mae!, mfe: t.mfe == null ? null : Math.max(t.mfe, (gross + high) * t.w) }
  })
  const note = [closed ? `${closed} already at the closing time` : '', unpriced ? `${unpriced} without a price` : ''].filter(Boolean).join(', ')
  return { trades: out, touched, ...(note ? { note } : {}) }
}
/** The trades of one test, or why it cannot be done. */
export function stressed(trades: Trade[], c: Context, id: Id, seed = 0): { trades: Trade[]; touched: number; note?: string } | string {
  const always = (): [boolean, boolean] => [true, true]
  switch (id) {
    case 'base': return { trades, touched: 0 }
    case 'edge25': return edge(trades, c, 0.25)
    case 'edge50': return edge(trades, c, 0.5)
    case 'missed': return missed(trades, c, seed)
    case 'best': return best(trades, c)
    case 'losses': {
      let touched = 0
      return { trades: trades.map((t) => { const v = t.p - c.cost(t); if (!c.inPer(t.d) || v >= 0) return t; touched++; return worse(t, -0.1 * v) }), touched }
    }
    case 'tick1': return extra(trades, c, 1, always)
    case 'tick2': return extra(trades, c, 2, always)
    case 'stops': return c.why ? extra(trades, c, 4, (t) => [false, /stop|break.?even/i.test(t.why)]) : 'the exit reason is not in the log'
    case 'open': return trades.some((t) => c.inPer(t.d) && !t.et) ? 'the entry time is not in the log' : extra(trades, c, 4, (t) => [t.et >= '09:30' && t.et < '09:35', false])
    case 'news': {
      const near = c.late?.near
      if (!near) return c.late?.missing ?? 'the prices for this have not been read yet'
      return trades.some((t) => c.inPer(t.d) && !t.xt) ? 'the exit time is not in the log' : extra(trades, c, 8, (t) => [!!near[t.n]?.[0], !!near[t.n]?.[1]])
    }
    case 'late1': return late(trades, c, 1)
    case 'late2': return late(trades, c, 2)
    case 'late5': return late(trades, c, 5)
    case 'all': {
      const a = edge(trades, c, 0.5)
      if (typeof a === 'string') return a
      const x = missed(extra(a.trades, c, 1, always).trades, c, seed)
      return { trades: x.trades, touched: a.touched }
    }
  }
}

export type Figures = { pass: number; fail: number; days: number | null }
/** One line of the table. n: trades in the period. no: why there is no figure. */
export type Row = { id: Id; n: number; touched: number; note?: string; no?: string } & Partial<Figures>
export type StressJob = Omit<Job, 'per'> & { per: string }
// Every start day of the period, through all rules of the plan, as on the Evaluation page.
const RUN = `(s=>{const D=daysOf(s);if(D.length<5)return null;let p=0,f=0;const L=[];for(let i=0;i<D.length;i++){const a=run(D,i);if(a.end=='pass'){p++;L.push(a.path.length-1)}else if(a.end=='fail')f++}
L.sort((a,b)=>a-b);return{pass:p/D.length,fail:f/D.length,days:L.length?(L[L.length>>1]+L[(L.length-1)>>1])/2:null}})`
const middle = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return (b[b.length >> 1] + b[(b.length - 1) >> 1]) / 2 }

/** settings: the sidebar in the words of design/app.js (calcSet). */
export function openStress(files: Files, plan: Plan, job: StressJob, settings: { per: string; slip: string }, lateData: Late | null) {
  const ask = openCalc(files, job.s, plan, { ...job, per: [job.per] })
  const trades = ask('TR') as Trade[], put = ask('(a=>{TR=a})') as (a: Trade[]) => void, run = ask(RUN) as (s: object) => Figures | null
  const inPer = ask('(d,p)=>inPer(d,p)') as (d: string, p: string) => boolean, fee = ask('(t=>feeX(t))') as (t: Trade) => number
  const cut = Number(settings.slip) * (ask('SLIP') as number)
  const c: Context = {
    inPer: (d) => inPer(d, settings.per), cost: (t) => cut * ((t as Trade & { sp: number }).sp) + fee(t), tick: ask('TICK') as number,
    why: ask('WHY') as boolean, limit: (ask('INFO.cost?.limit??null') as string | null), flat: plan.flat, late: lateData,
  }
  const n = trades.filter((t) => c.inPer(t.d)).length
  return (id: Id): Row => {
    const draws: Figures[] = []
    let touched = 0, note: string | undefined
    for (let seed = 1; seed <= (id === 'missed' || id === 'all' ? DRAWS : 1); seed++) {
      const x = stressed(trades, c, id, seed)
      if (typeof x === 'string') return { id, n, touched: 0, no: x }
      put(x.trades)
      const r = run(settings)
      put(trades)
      if (!r) return { id, n, touched: x.touched, no: 'too few trades fit the account' }
      draws.push(r); touched = x.touched; note = x.note
    }
    const days = draws.flatMap((r) => (r.days === null ? [] : [r.days]))
    return { id, n, touched, note, pass: middle(draws.map((r) => r.pass)), fail: middle(draws.map((r) => r.fail)), days: days.length ? middle(days) : null }
  }
}

// The limits of the verdict, fixed on December 25, 2026, before any result was seen. Never move them after seeing results.
export const ABOVE_COIN = 0.1, MOST_DROP = 0.15, NEAR_COIN = 0.05
export type Verdict = { word: 'Holds' | 'Weakens' | 'Fragile'; worst: Row; base: number; unchecked: number }
/** From every test of a weaker strategy and of worse fills, not "all at once". coin: the coin flip of the settings as they are. */
export function verdictOf(rows: Row[], coin: number): Verdict | null {
  const base = rows.find((r) => r.id === 'base')?.pass, tests = rows.filter((r) => r.id !== 'base' && r.id !== 'all'), done = tests.filter((r) => r.pass !== undefined)
  if (base === undefined || !done.length) return null
  const worst = done.reduce((a, b) => (b.pass! < a.pass! ? b : a)), e = 1e-9
  const word = worst.pass! <= coin + NEAR_COIN + e ? 'Fragile' : done.every((r) => r.pass! >= coin + ABOVE_COIN - e && r.pass! >= base - MOST_DROP - e) ? 'Holds' : 'Weakens'
  return { word, worst, base, unchecked: tests.length - done.length }
}
