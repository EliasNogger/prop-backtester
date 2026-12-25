// Stage plans on plans with rules: several strategies in one account. The account rules are those of plan-rules.js (evaluation run, funded account, account slot);
// nothing about them is written here. No browser things, so tests can run it.
import type { Check, Found, Opts, Run, Searched, Stage, StagePlan, State, Test } from './all-stage'
import { blocked, type Compare, type Win, STAGE_REST, STAGE_WINS } from './all-data'
import { risesInTrade, type FundedRules, type Plan, type StrategyInfo } from './app'
import { openCalc, sizesOf, type Files } from './finder-core'
import { judgedLimit, riskTop } from './own-limit'

type Trade = { t: object; p: number; m: number; q: number; hi?: number; way?: unknown }
type Line = [d: string, t: Trade[], gap?: unknown]
type Days = Line[] & { day?: (j: number, b: number, left: number, xs: Trade[]) => Trade[]; own?: boolean }
type Funded = Line[][] & { pick?: (b: number) => number; own?: boolean }
type Acc = { end: 'pass' | 'fail' | 'open'; path: { length: number }; d0: string; d1: string; shut?: boolean; rounds: unknown[] }
type Fund = { i: number; e: number; end: 'fail' | 'done' | 'open'; pays: { j: number; d: string; got: number }[] }
type Slot = { net: number; low: number; evals: number; payouts: number; ev: [string, number, string][] }
type S = { per: string; sz: string; slip: number; stop: string; rk: '0'; fz: 'same'; path: string; fee: string; when: string }
type Level = { n: number; m: number; i: number }
/** The functions of one strategy's calculation page. */
type Page = {
  points: (s: S) => Line[]; run: (D: Days, i: number) => Acc; funded: (L: Funded, i: number, s: S) => Fund; slot: (X: object, i: number, until: string) => Slot
  addDays: (d: string, n: number) => string; between: (a: string, b: string) => number; qtl: (a: number[], f: number) => number
  cutDay: (xs: Trade[], level: number) => Trade[]; wayOf: (x: Trade) => unknown; highOf: (x: Trade) => number; lossOf: (t: object, slip: number) => number
  PARTS: {
    evalDays: (D: Line[], sz: string, s: S, ne: number, n: number, m: number) => Line[]
    fundDays: (D: Line[], sz: string, s: S, ne: number, levels: Level[]) => Line[][]
    of: (s: S) => { price: number | null; fixed: number | null; funded: FundedRules | null }
  }
  HASSTOP: boolean; HASMFE: boolean; MICRO: boolean; UP: number; FIRST: string; END_: string; STRATEGY: string
}
const PAGE = '({points,run,funded,slot,addDays,between,qtl,cutDay,wayOf,highOf,lossOf,PARTS,HASSTOP,HASMFE,MICRO:!!MICRO,UP,FIRST,END_,STRATEGY})'
/** The date arithmetic of funded.js, remembered, as in best-core.ts. */
const MEMO = `for(const k of['addMonths','addDays','between']){const f=eval(k),m=new Map;eval(k+'=(a,b)=>{let x=m.get(a);if(x===undefined)m.set(a,x=new Map);let v=x.get(b);if(v===undefined)x.set(b,v=f(a,b));return v}')}`
const NONE: Trade[] = []

/** The stages of a plan by what they do. eval: passes the evaluation. low, high: the funded account below and from `from`. */
type Role = 'eval' | 'low' | 'high'
const rolesOf = (plan: Plan): Role[] => {
  const r = Object.values(plan.rules!)[0]
  return plan.instant ? ['low', 'high'] : r.fixed || !r.funded ? ['eval'] : ['eval', 'low', 'high']
}
/** Whether two stages trade alike. */
const same = (a: Stage, b: Stage) => a.id === b.id && a.sz === b.sz && a.day === b.day && a.most === b.most

type Tier = Level & { v: number; k: number }
/** The plan's contract levels, split at `from`, each with the stage that trades it and the smaller of the firm's and the stage's limit. */
function tiersOf(rules: FundedRules, from: number, low: number, st: Stage[]): Tier[] {
  const out: Tier[] = []
  let lo = -Infinity
  rules.scale.forEach(([top, n, m], i) => {
    const hi = top ?? Infinity, put = (v: number, k: number) => out.push({ v, i, k, n: Math.min(n, Math.floor(st[k].most / 10)), m: Math.min(m, st[k].most) })
    if (lo < from) put(Math.min(hi, from), low)
    if (hi > from) put(hi, low + 1)
    lo = hi
  })
  return out
}

/** The days of a plan, all stages on the same list. ref: each stage's days without its day stop. pass: the days of the evaluation (a plan funded at once: of both its stages). fund: one line per contract level. */
type Book = { dates: string[]; ref: Line[][]; pass: Line[][]; fund: Line[][]; /** Where each funded line ends, and its stage. */ v: number[]; k: number[] }
type Made = { V: Days; L: Funded }
/** Changes the days of one stage, for a safety test. */
type Variant = (k: number, line: Line[]) => Line[]

export function openStages(plan: Plan, opts: Opts, files: (id: string) => Files, market: string[]) {
  const pages = new Map<string, Page>(), roles = rolesOf(plan), intraday = risesInTrade(plan), instant = !!plan.instant
  const page = (id: string) => {
    let p = pages.get(id)
    if (!p) {
      const code = openCalc(files(id), id, plan, { s: id, per: [], slip: '1', keep: opts.keep, deal: opts.deal, news: opts.news, cut: '0' })
      code("inPer=(d,id)=>{const i=id.indexOf('|');return d>=id.slice(0,i)&&d<=id.slice(i+1)}")
      code(MEMO)
      pages.set(id, (p = code(PAGE) as Page))
    }
    return p
  }
  // Where the firm's daily limit ends the account (FTMO Pro), an own one below it is kept, as in Plan finder and Compare.
  const set = (P: StagePlan, per: string, slip = P.slip ?? 0): S => ({ per, sz: P.st[0].sz, slip, stop: judgedLimit(plan, P.path ?? 's', P.fee ?? 's'), rk: '0', fz: 'same', path: P.path ?? 's', fee: P.fee ?? 's', when: P.when ?? 'a' })

  // The days of one strategy and size, shared between everything that needs them.
  const made = new Map<string, Line[]>(), trading = new Map<string, Line[]>()
  const points = (id: string, per: string, slip: number) => {
    const key = `${id}|${per}|${slip}`
    let v = trading.get(key)
    if (!v) trading.set(key, (v = page(id).points({ per, slip } as S)))
    return v
  }
  const rawEval = (st: Stage, s: S) => {
    const key = `e|${s.stop}|${st.id}|${s.per}|${s.slip}|${st.sz}|${st.most}`
    let v = made.get(key)
    if (!v) made.set(key, (v = page(st.id).PARTS.evalDays(points(st.id, s.per, s.slip), st.sz, s, 0, Math.min(plan.nq, Math.floor(st.most / 10)), Math.min(plan.mnq, st.most))))
    return v
  }
  const rawFund = (st: Stage, s: S, t: Level) => {
    const key = `f|${st.id}|${s.per}|${s.slip}|${st.sz}|${t.n}|${t.m}|${t.i}|${s.fee}${s.path}`
    let v = made.get(key)
    if (!v) made.set(key, (v = page(st.id).PARTS.fundDays(points(st.id, s.per, s.slip), st.sz, s, 0, [t])[0]))
    return v
  }

  // A day stop and, where the loss floor follows the open profit, each trade's way. Both are worked out by the strategy's own page.
  const prepared = new WeakSet<Trade[]>()
  const prep = (id: string, xs: Trade[]) => {
    if (!intraday || prepared.has(xs)) return xs
    const p = page(id)
    for (const x of xs) { p.wayOf(x); x.hi = p.highOf(x) }
    prepared.add(xs)
    return xs
  }
  /** The day ended once closed profit plus the best open profit reaches the level (cutDay: a limit order, one tick past). Without that column only closed profit counts. */
  const cut = (id: string, xs: Trade[], level: number) => {
    if (!(level > 0) || !xs.length) return xs
    const p = page(id)
    if (p.HASMFE) return prep(id, p.cutDay(xs, level))
    let made = 0
    const k = xs.findIndex((x) => (made += x.p) >= level - 1e-6)
    return k < 0 ? xs : prep(id, [...xs.slice(0, k), { ...xs[k], p: level - (made - xs[k].p), way: null }])
  }

  // Lines on a shared list of dates. A day without a session counts on the next one.
  const aligned = new WeakMap<Line[], WeakMap<string[], Line[]>>()
  const align = (line: Line[], dates: string[]) => {
    let by = aligned.get(line)
    if (!by) aligned.set(line, (by = new WeakMap()))
    let out = by.get(dates)
    if (out) return out
    out = dates.map((d): Line => [d, NONE, null])
    let j = 0
    for (const [d, xs, gap] of line) {
      while (j < dates.length && dates[j] < d) j++
      if (j === dates.length) break
      out[j] = [dates[j], out[j][1].length ? [...out[j][1], ...xs] : xs, gap ?? out[j][2]]
    }
    by.set(dates, out)
    return out
  }
  const stopped = new WeakMap<Line[], Map<string, Line[]>>()
  const stop = (id: string, line: Line[], level: number) => {
    let by = stopped.get(line)
    if (!by) stopped.set(line, (by = new Map()))
    const key = `${id}|${level}`
    let out = by.get(key)
    if (!out) by.set(key, (out = line.map(([d, xs, gap]): Line => [d, cut(id, prep(id, xs), level), gap])))
    return out
  }

  /** The window every strategy of the plan has trades in. */
  const span = (st: Stage[], a: string, b: string) => {
    for (const { id, sz } of st) if (sz[0] === 'R' && !page(id).HASSTOP) throw new Error(`${page(id).STRATEGY} does not have a stop for every trade, so its size cannot follow the risk. Choose a number of contracts for that stage.`)
    return [[a, ...st.map((s) => page(s.id).FIRST)].sort().at(-1)!, [b, ...st.map((s) => page(s.id).END_)].sort()[0]]
  }
  const stagesUsed = (P: StagePlan) => roles.map((_, k) => P.st[Math.min(k, P.st.length - 1)])
  /** The days with a trade of any stage. With one strategy they are its own, as everywhere else in the app. */
  const tradeDates = (st: Stage[], per: string, slip: number) => [...new Set(st.flatMap((s) => points(s.id, per, slip).map((l) => l[0])))].sort()
  /** Market days, for drawn years: a day without a trade is part of them. */
  const marketDates = (from: string, to: string) => {
    const out = market.filter((d) => d >= from && d <= to), last = market.at(-1) ?? ''
    for (let t = Date.parse(last >= from ? last : from) + (last >= from ? 864e5 : 0); t <= Date.parse(to); t += 864e5) if (new Date(t).getUTCDay() % 6) out.push(new Date(t).toISOString().slice(0, 10))
    return out
  }

  /** dates: the shared list. per, s: where the trades come from. */
  function book(P: StagePlan, s: S, dates: string[], change?: Variant): Book {
    const st = stagesUsed(P), exec = page(st[0].id), rules = exec.PARTS.of(s).funded
    const line = (k: number, raw: Line[]) => align(change ? change(k, raw) : raw, dates)
    const low = roles.indexOf('low'), tiers = low < 0 || !rules ? [] : tiersOf(rules, P.from, low, st)
    const passing = instant ? [0, 1] : [0]
    const pass = passing.map((k) => stop(st[k].id, line(k, rawEval(st[k], s)), 0))
    const fund = tiers.map((t) => stop(st[t.k].id, line(t.k, rawFund(st[t.k], s, t)), st[t.k].day))
    const ref = st.map((q, k) => {
      if (roles[k] === 'eval') return pass[0]
      const own = tiers.filter((t) => t.k === k).at(-1) ?? { ...tiers.at(-1)!, n: Math.min(plan.nq, Math.floor(q.most / 10)), m: Math.min(plan.mnq, q.most) }
      return line(k, rawFund(q, s, own))
    })
    return { dates, ref, pass, fund, v: tiers.map((t) => t.v), k: tiers.map((t) => t.k) }
  }
  /** Hands the days to the account rules: which line counts at which balance, and the evaluation's day stop. */
  function assemble(P: StagePlan, B: Book, keep?: number[]): Made {
    const st = stagesUsed(P), pick = (line: Line[]) => (keep ? keep.map((i) => line[i]) : line)
    const lines = B.pass.map(pick), V = lines[0].slice() as Days, two = instant && !same(st[0], st[1])
    if (two || (!instant && st[0].day > 0)) {
      V.day = (j, b, left) => {
        const k = two && b >= P.from ? 1 : 0, q = st[k], xs = lines[k][j][1]
        return q.day ? cut(q.id, xs, instant ? q.day : Math.min(q.day, left)) : xs
      }
      V.own = two
    } else if (instant && st[0].day > 0) V.day = (j) => cut(st[0].id, lines[0][j][1], st[0].day)
    const L = B.fund.slice() as Funded, v = B.v
    if (L.length) {
      L.pick = (b) => { let i = 0; while (i < v.length - 1 && b >= v[i]) i++; return i }
      const low = roles.indexOf('low')
      L.own = !same(st[low], st[low + 1])
    }
    return { V, L }
  }
  /** The same book with the days in another order. take: for each stage which day stands at each place. */
  const drawn = (B: Book, dates: string[], take: number[][]): Book => {
    const move = (line: Line[], k: number) => take[k].map((a, j): Line => [dates[j], line[a][1], line[a][2]])
    return { ...B, dates, ref: B.ref.map(move), pass: B.pass.map((l, i) => move(l, i)), fund: B.fund.map((l, i) => move(l, B.k[i])) }
  }

  /** Each day's result of a stage, in dollars, or in planned losses where the size follows the risk. */
  const gains = (st: Stage, line: Line[], slip: number) => {
    const p = page(st.id), risk = st.sz[0] === 'R'
    return line.map(([, xs]) => xs.reduce((t, x) => t + (risk ? x.p / (x.q * p.lossOf(x.t, slip)) : x.p), 0))
  }
  /** Running totals of weights under which the average day is (1 - share) of what it was: bad days are drawn more often, as in design/stages.js. */
  const weights = (g: number[], want: number, top: number, steps: number, from: number) => {
    const u = Math.sqrt(g.reduce((t, q) => t + q * q, 0) / g.length) || 1
    const f = (l: number) => { let a = 0, b = 0; for (const q of g) { const w = Math.exp((-l * q) / u); a += w * q; b += w } return a / b }
    let lo = from, hi = top
    for (let i = 0; i < steps; i++) { const m = (lo + hi) / 2; if (f(m) > want) lo = m; else hi = m }
    let c = 0
    return { l: lo, of: (l: number) => g.map((q) => (c += Math.exp((-l * q) / u))) }
  }
  const find = (w: number[], t: number) => { let a = 0, b = w.length - 1; while (a < b) { const m = (a + b) >> 1; if (w[m] < t) a = m + 1; else b = m } return a }
  const median = (v: number[]) => { const a = v.sort((x, y) => x - y), n = a.length; return n ? (a[n >> 1] + a[(n - 1) >> 1]) / 2 : NaN }
  const share = <T,>(list: T[], f: (x: T) => boolean) => (list.length ? list.filter(f).length / list.length : NaN)

  /** The plan on every real start day of a stretch of years. flip: the same trades without their average profit, days drawn at random. */
  function run(P: StagePlan, a: string, b: string, flip = false): Run {
    const st = stagesUsed(P), [from, to] = span(st, a, b), per = `${from}|${to}`, slip = P.slip ?? 0, exec = page(st[0].id), s = set(P, per)
    let dates = from <= to ? tradeDates(st, per, slip) : []
    if (dates.length < 5) return { from: b, end: a, n: dates.length, pass: NaN, open: NaN, days: NaN, p1: NaN, mid: NaN, lo: NaN, hi: NaN, avg: NaN, lost: NaN, worst: NaN, none: NaN, fast: NaN, evals: NaN, pays: NaN }
    const real = dates
    let B = book(P, s, dates)
    if (flip) {
      const W = st.map((q, k) => weights(gains(q, B.ref[k], slip), 0, 3, 60, -3)).map((w) => w.of(w.l))
      const gap = (exec.between(dates[0], dates.at(-1)!) + 1) / dates.length, D = Array.from({ length: 4000 }, (_, i) => exec.addDays('2001-01-01', Math.floor(i * gap)))
      let z = 19
      const t = D.map(() => (z = (z * 48271) % 2147483647) / 2147483647), take = W.map((w) => t.map((r) => find(w, r * w.at(-1)!)))
      B = drawn(B, D, take)
      dates = D
    }
    const M = assemble(P, B), E = plan.instant ? [] : dates.map((_, i) => exec.run(M.V, i))
    // Passes are counted from days with a trade, as on the other pages.
    const keep = dates.flatMap((_, i) => (B.pass.some((l) => l[i][1].length) ? [i] : []))
    const V = keep.length === dates.length ? M.V : assemble(P, B, keep).V
    const tried = keep.length < 5 ? [] : V === M.V && E.length ? E : keep.map((_, i) => exec.run(V, i)), won = tried.filter((x) => x.end === 'pass')
    const { money, accounts } = results(s, dates, M, E, exec)
    return {
      from: real[0], end: real.at(-1)!, n: real.length, pass: tried.length ? won.length / tried.length : NaN, open: share(tried, (x) => x.end === 'open'), days: median(won.map((x) => x.path.length - 1)),
      p1: share(accounts, (x) => x.pays.length > 0), avg: accounts.length ? accounts.reduce((t, x) => t + x.pays.reduce((u, p) => u + p.got, 0), 0) / accounts.length : NaN, ...money,
    }
  }
  /** One funded account of the plan from the day i of its trading days, for the tests to recount. */
  function account(P: StagePlan, a: string, b: string, i: number) {
    const st = stagesUsed(P), [from, to] = span(st, a, b), per = `${from}|${to}`, s = set(P, per), dates = tradeDates(st, per, P.slip ?? 0)
    return { dates, ...(page(st[0].id).funded(assemble(P, book(P, s, dates)).L, i, s) as Fund & { path: number[] }) }
  }
  /** What a year costs and brings, from every start day with a full year after it. */
  function results(s: S, dates: string[], M: Made, E: Acc[], exec: Page) {
    const made: Fund[] = [], F = (i: number) => (made[i] ??= exec.funded(M.L, i, s)), X = { D: dates.map((d) => [d]), E, F, s }
    const price = exec.PARTS.of(s), end = exec.addDays(dates.at(-1)!, 1)
    // Accounts from every day the funded account starts with a trade. A challenge has no funded account: its fixed payout is the end.
    const accounts: Fund[] = price.fixed
      ? M.V.flatMap(([, xs], i) => { if (!xs.length) return []; const x = E[i], j = Math.min(i + x.path.length - 2, dates.length - 1); return [{ i, e: j, end: x.end === 'open' ? 'open' : 'done', pays: x.end === 'pass' ? [{ j, d: dates[j], got: price.fixed! }] : [] } as Fund] })
      : M.L.length ? dates.flatMap((_, i) => (M.L[0][i][1].length ? [F(i)] : [])) : []
    const Y: Slot[] = [], first: number[] = []
    if (price.price !== null) for (let i = 0; i < dates.length; i++) {
      const until = exec.addDays(dates[i], 365)
      if (until > end) continue
      const y = exec.slot(X, i, until), p = y.ev.find((v) => v[1] > 0)
      Y.push(y); first.push(p ? exec.between(y.ev[0][0], p[0]) + 1 : 366)
    }
    const net = Y.map((y) => y.net), mean = (f: (y: Slot) => number) => (Y.length ? Y.reduce((t, y) => t + f(y), 0) / Y.length : NaN)
    return {
      accounts,
      money: { mid: exec.qtl(net, 0.5), lo: exec.qtl(net, 0.1), hi: exec.qtl(net, 0.9), lost: share(net, (v) => v < 0), worst: Y.length ? Math.min(...net) : NaN, none: share(Y, (y) => !y.payouts), fast: exec.qtl(first, 0.5), evals: mean((y) => y.evals), pays: mean((y) => y.payouts) },
    }
  }

  // ---- Monte Carlo and stress tests, as design/stages.js runs them: years of 252 trading days drawn from the real ones in blocks of 10.
  const DRAWN = 252, BLOCK = 10
  /** Books on market days, for the drawn years. */
  function marketBook(P: StagePlan, a: string, b: string, change?: Variant, slip = P.slip ?? 0) {
    const st = stagesUsed(P), [from, to] = span(st, a, b), per = `${from}|${to}`, s = set(P, per, slip), dates = from <= to ? marketDates(from, to) : []
    if (dates.length < 20) throw new Error('Too few trading days in these years.')
    return { B: book(P, s, dates, change), s, st }
  }
  function mc(P: StagePlan, { B, s, st }: ReturnType<typeof marketBook>, years: number, o: { cut?: number[]; fan?: boolean } = {}) {
    const exec = page(st[0].id), n = B.dates.length, year = Array.from({ length: DRAWN }, (_, i) => exec.addDays('2001-01-01', Math.floor((i * 365) / DRAWN)))
    const W = st.map((q, k) => {
      const c = o.cut?.[k]
      if (!c) return null
      const g = gains(q, B.ref[k], s.slip), G = g.map((_, i) => { let t = 0; for (let j = 0; j < BLOCK; j++) t += g[(i + j) % n]; return t }), m = G.reduce((t, v) => t + v, 0) / n
      if (m <= 0) return null
      const w = weights(G, m * (1 - c), 8, 45, 0)
      return w.of(w.l)
    })
    const z = [11, 222, 3333], rnd = (k: number) => (z[k] = (z[k] * 48271) % 2147483647) / 2147483647
    for (let k = 0; k < 3; k++) for (let i = 0; i < 20; i++) rnd(k)
    const Y: { net: number; low: number; evals: number; pays: number; first: number; ev: Slot['ev'] }[] = [], take = st.map(() => new Array<number>(DRAWN))
    for (let y = 0; y < years; y++) {
      st.forEach((_, k) => {
        for (let j = 0; j < DRAWN; j += BLOCK) {
          const r = rnd(k), w = W[k], from = w ? find(w, r * w[n - 1]) : Math.floor(r * n)
          for (let q = 0; q < BLOCK && j + q < DRAWN; q++) take[k][j + q] = (from + q) % n
        }
      })
      const M = assemble(P, drawn(B, year, take))
      M.V.own = true
      if (M.L.length) M.L.own = true
      const evals: Acc[] = [], made: Fund[] = []
      const E = new Proxy([] as Acc[], { get: (_, i) => (evals[i as unknown as number] ??= exec.run(M.V, Number(i))) })
      const r = exec.slot({ D: year.map((d) => [d]), E, F: (i: number) => (made[i] ??= exec.funded(M.L, i, s)), s }, 0, '9999'), p = r.ev.find((v) => v[1] > 0)
      Y.push({ net: r.net, low: r.low, evals: r.evals, pays: r.payouts, first: p ? exec.between(year[0], p[0]) + 1 : 366, ev: o.fan ? r.ev : [] })
    }
    const net = Y.map((q) => q.net), c = (f: (q: (typeof Y)[number]) => boolean) => share(Y, f), avg = (f: (q: (typeof Y)[number]) => number) => Y.reduce((t, q) => t + f(q), 0) / years
    let fan: number[][] = []
    if (o.fan) {
      const weeks = Array.from({ length: 53 }, (): number[] => [])
      for (const q of Y) { let t = 0, i = 0; for (let w = 0; w < 53; w++) { const d = exec.addDays(year[0], w * 7); while (i < q.ev.length && q.ev[i][0] <= d) t += q.ev[i++][1]; weeks[w].push(t) } }
      fan = weeks.map((v) => [0.05, 0.25, 0.5, 0.75, 0.95].map((f) => exec.qtl(v, f)))
    }
    return { mid: exec.qtl(net, 0.5), lo: exec.qtl(net, 0.1), hi: exec.qtl(net, 0.9), lost: c((q) => q.net < 0), none: c((q) => !q.pays), need: -exec.qtl(Y.map((q) => q.low), 0.05), evals: avg((q) => q.evals), pays: avg((q) => q.pays), fast: exec.qtl(Y.map((q) => q.first), 0.5), first: [30, 60, 90, 180].map((d) => c((q) => q.first <= d)), fan }
  }
  const trades = (f: (k: number, xs: Trade[], d: string) => Trade[]): Variant => (k, line) => line.map(([d, xs, gap]): Line => [d, f(k, xs, d), gap])
  /** Losing trades and every worst open loss 15% bigger. The best open profit stays where it was: it hangs on the trade's result, so that moves along. */
  const bigger = (st: Stage[]) => trades((k, xs) => xs.map((x) => {
    const more = x.p < 0 ? 0.15 * x.p : 0, t = x.t as { p: number }
    return { ...x, p: x.p + more, m: x.m * 1.15, way: null, t: { ...t, p: t.p + more / (x.q * page(st[k].id).UP) } }
  }))
  /** holds: at most 2 in 10 years lose. shaky: more than that. breaks: the usual year loses. */
  const stateOf = (r: { mid: number; lost: number }): State => (r.mid <= 0 ? 'breaks' : r.lost > 0.2 ? 'shaky' : 'holds')
  const riskLadder = () => [0.05, 0.075, 0.1, 0.125, 0.15, 0.2, 0.25, 0.3, 0.375, 0.5, 0.625, 0.75, 1].map((f) => `R${tidy(f * plan.loss)}`)
  const tidy = (v: number) => { const step = plan.loss >= 1000 ? 25 : plan.loss >= 100 ? 5 : 1; return Math.max(step, Math.round(v / step) * step) }
  /** Where the firm's daily limit ends the account, no trade in a suggestion risks more than the own limit below it. */
  const calmLadder = () => { const top = riskTop(plan), all = riskLadder().filter((z) => +z.slice(1) <= top); return Number.isFinite(top) && !all.includes(`R${top}`) ? [...all, `R${top}`] : all }
  const ladder = (st: Stage) => {
    const list = st.sz[0] === 'R' ? calmLadder() : sizesOf(plan, page(st.id).MICRO), worth = (v: string) => (v[0] === 'R' ? +v.slice(1) : v[0] === 'N' ? 10 * +v.slice(1) : +v)
    return list.some((v) => worth(v) === worth(st.sz)) ? list.map((v) => (worth(v) === worth(st.sz) ? st.sz : v)) : [...list, st.sz].sort((a, b) => worth(a) - worth(b))
  }
  const resize = (st: Stage, step: number): Stage => { const l = ladder(st), i = l.indexOf(st.sz); return { ...st, sz: l[Math.max(0, Math.min(l.length - 1, i + step))] } }

  /** The whole safety check of a plan on the days from a to b: the tests, names and limits of stageCheck in design/stages.js. others: [name, from, to] of the other stretches. */
  async function check(P: StagePlan, a: string, b: string, others: string[][], tick?: (done: number) => void | Promise<void>): Promise<Check> {
    if (page(P.st[0].id).PARTS.of(set(P, `${a}|${b}`)).price === null) throw new Error('The price of this plan is not known.')
    let done = 0
    const step = async () => { await tick?.(++done) }, st = stagesUsed(P), T: Test[] = [], M = marketBook(P, a, b)
    const base = mc(P, M, 1500, { fan: true })
    const add = async (k: string, name: string, why: string, r: { mid: number; lo: number; lost: number }) => { T.push({ k, name, why, mid: r.mid, lo: r.lo, lost: r.lost, state: stateOf(r) }); await step() }
    const changed = (change: Variant, Q = P) => mc(Q, marketBook(Q, a, b, change), 400)
    await add('mc', 'Monte Carlo', 'the same days in another order', base)
    for (const [k, n, name, why] of [['slip1', 1, '1 more tick of slippage', 'on every entry, stop and exit at market'], ['slip2', 2, '2 more ticks of slippage', 'the same, with bad fills all year']] as const)
      await add(k, name, why, mc(P, marketBook(P, a, b, undefined, (P.slip ?? 0) + n), 400))
    await add('loss', 'Losses 15% bigger', 'stops fill worse than planned', changed(bigger(st)))
    // The same trades are missed at every contract level of a stage.
    const [from, to] = span(st, a, b), per = `${from}|${to}`
    let z = 77
    const rnd = () => (z = (z * 48271) % 2147483647) / 2147483647
    const no = (x: Trade) => (x.t as { n: number }).n
    const missed = st.map((q) => new Set(points(q.id, per, P.slip ?? 0).flatMap(([, xs]) => xs).filter(() => rnd() < 0.1).map(no)))
    await add('miss', '1 in 10 trades missed', 'at random, for example no connection', changed(trades((k, xs) => xs.filter((x) => !missed[k].has(no(x))))))
    const without = M.B.ref.map((line) => {
      const g = line.map(([, xs]) => xs.reduce((t, x) => t + x.p, 0)), c = [...g].sort((x, y) => y - x)[Math.max(0, Math.round(g.length / 100) - 1)]
      return new Set(line.flatMap(([d], i) => (g[i] >= c && g[i] > 0 ? [d] : [])))
    })
    const market = (d: string) => { const v = M.B.dates; let x = 0, y = v.length - 1; while (x < y) { const m = (x + y) >> 1; if (v[m] < d) x = m + 1; else y = m } return v[x] }
    await add('best', 'Without the best days', 'the best 1 in 100 days never come', changed(trades((k, xs, d) => (without[k].has(market(d)) ? NONE : xs))))
    const sized = [1, -1].map((d) => { const Q = { ...P, st: P.st.map((q) => resize(q, d)) }; return mc(Q, marketBook(Q, a, b), 400) })
    await add('size', 'One size bigger or smaller', 'the weaker of the two', sized[0].mid < sized[1].mid ? sized[0] : sized[1])
    const ids = [...new Set(st.map((q) => q.id))]
    let dead: ReturnType<typeof mc> | null = null, who = ''
    if (ids.length > 1) {
      for (const id of ids) { const r = mc(P, M, 400, { cut: st.map((q) => (q.id === id ? 1 : 0)) }); if (!dead || r.mid < dead.mid) { dead = r; who = id } }
      await add('dead', 'One strategy stops working', who, dead!)
    }
    await add('half', 'Half the edge', 'average profit per trade is halved', mc(P, M, 400, { cut: st.map(() => 0.5) }))
    for (const [name, c, d] of others) {
      const r = run(P, c, d), part = !(r.n >= 5) || r.from > page(st[0].id).addDays(c, 200) || r.end < page(st[0].id).addDays(d, -40) || Number.isNaN(r.mid)
      T.push(part ? { k: 'per', name, why: 'no trades for part of this period', state: 'none' } : { k: 'per', name, why: 'real days, in their real order', mid: r.mid, lo: r.lo, lost: r.lost, state: stateOf(r) })
    }
    const coin = mc(P, M, 400, { cut: st.map(() => 1) })
    let lo = 0, hi = 1
    if (base.mid <= 0) hi = 0
    else if (coin.mid <= 0) for (let i = 0; i < 5; i++) { const c = (lo + hi) / 2; if (mc(P, M, 300, { cut: st.map(() => c) }).mid > 0) lo = c; else hi = c }
    else lo = 1
    const n = T.filter((t) => t.state !== 'none'), h = n.filter((t) => t.state === 'holds').length, br = n.filter((t) => t.state === 'breaks').length, first = n[0].state !== 'holds' || n[1].state === 'breaks'
    return { base, T, coin, edge: base.mid <= 0 ? 0 : lo, holds: h, breaks: br, n: n.length, verdict: first || br > 2 ? 'unsafe' : h === n.length ? 'tough' : br || h < 0.7 * n.length ? 'fragile' : 'care' }
  }

  /** Whether something that traded from..end covers (almost) all of a..b. */
  const whole = (from: string, end: string, a: string, b: string) => Date.parse(from) - Date.parse(a) <= 200 * 864e5 && Date.parse(b) - Date.parse(end) <= 40 * 864e5

  // ---- The search. It looks at the stretch of years w alone; the figures for the other stretches are worked out afterwards, for the four plans it chose.
  type Score = { mid: number; lo: number; pays: number; fast: number; buys: number }
  type Tried = Score & { P: StagePlan }
  function search(slip: number, w: Win, win: Compare['win'], strategies: StrategyInfo[], tick: (share: number) => void = () => {}, budget = 55e3): Searched {
    const started = Date.now(), [a, b] = win[w], per = `${a}|${b}`, keys = Object.keys(plan.rules!)
    const first: StagePlan = { st: [], from: plan.loss, fee: keys[0][0] as 's' | 'n', path: keys[0][1] as 's' | 'c', when: 'a', slip }
    const dates = marketDates(a, b)
    // Only strategies that may be used on this plan, have trades over the whole stretch and made money in it.
    const usable = strategies.filter((x) => !blocked(x, plan).length && whole(x.first, x.end, a, b))
    const ids = usable.map((x) => x.id).filter((id) => points(id, per, slip).reduce((t, [, xs]) => t + xs.reduce((u, x) => u + x.p, 0), 0) > 0)
    if (!ids.length) return { tried: 0, best: [] }
    const exec = page(ids[0])
    if (exec.PARTS.of(set({ ...first, st: [{ sz: '1' } as Stage] }, per)).price === null) throw new Error('The price of this plan is not known.')
    const whens: ('a' | 'f')[] = Object.values(plan.rules!)[0].funded?.cap ? ['a', 'f'] : ['a'], most = Math.max(10 * plan.nq, plan.mnq)
    const end = exec.addDays(dates.at(-1)!, 1), all = dates.flatMap((d, i) => (exec.addDays(d, 365) <= end ? [i] : [])), starts = all.filter((_, i) => !(i % Math.max(1, Math.floor(all.length / 200))))
    const D = dates.map((d) => [d]), sk = (q: Stage) => `${q.id},${q.sz},${q.day}`
    const evs = new Map<string, Acc[]>(), funds = new Map<string, Fund[]>(), seen = new Map<string, Tried>()
    const measure = (P: StagePlan): Tried => {
      const st = stagesUsed(P), key = `${st.map(sk).join('|')}|${P.from},${P.path},${P.fee},${P.when}`
      let r = seen.get(key)
      if (r) return r
      const s = set(P, per), instantKey = instant ? `${sk(st[1])},${P.from}` : ''
      let M: Made | null = null
      const days = () => (M ??= assemble(P, book(P, s, dates)))
      const ek = `${sk(st[0])}|${instantKey}`, fk = `${st.slice(instant ? 0 : 1).map(sk).join('|')}|${P.from},${P.path},${P.fee},${P.when}`
      let evals = evs.get(ek), made = funds.get(fk)
      if (!evals) evs.set(ek, (evals = []))
      if (!made) { if (funds.size > 250) funds.clear(); funds.set(fk, (made = [])) }
      const E = new Proxy([] as Acc[], { get: (_, i) => evals[i as unknown as number] ??= short(exec.run(days().V, Number(i))) })
      const F = (i: number) => (made[i] ??= lean(exec.funded(days().L, i, s))), X = { D, E, F, s }
      const net: number[] = [], wait: number[] = []
      let pays = 0, buys = 0
      for (const i of starts) {
        const y = exec.slot(X, i, exec.addDays(dates[i], 365)), p = y.ev.find((v) => v[1] > 0)
        net.push(y.net); pays += y.payouts; buys += y.evals; wait.push(p ? exec.between(y.ev[0][0], p[0]) + 1 : 366)
      }
      r = { P, mid: exec.qtl(net, 0.5), lo: exec.qtl(net, 0.1), pays: pays / starts.length, fast: exec.qtl(wait, 0.5), buys: buys / starts.length }
      seen.set(key, r)
      return r
    }
    const short = (x: Acc): Acc => ({ end: x.end, path: { length: x.path.length }, shut: x.shut, rounds: x.rounds, d0: '', d1: '' })
    const lean = (f: Fund): Fund => ({ i: f.i, e: f.e, end: f.end, pays: f.pays })
    // Fast and frequent payouts only count for plans that also leave at least half as much money as the best one. More than 12 accounts a year is not a plan anyone would follow.
    let top = 0
    const poor = (r: Score) => (r.mid < top / 2 ? 1e6 - r.mid / 1e3 : 0)
    const GOALS: ((r: Score) => number)[] = [(r) => r.mid, (r) => r.lo, (r) => r.pays - poor(r), (r) => -r.fast + r.pays / 1e3 - poor(r)]
    const score = (g: number, r: Score) => { const v = GOALS[g](r); return Number.isNaN(v) ? -Infinity : r.buys > 12 ? v - 1e9 : v }
    const list = (g: number) => [...seen.values()].sort((x, y) => score(g, y) - score(g, x))

    const risk = calmLadder(), counts = new Map<string, string[]>(), sizes = (id: string) => (page(id).HASSTOP ? risk : counts.get(id) ?? counts.set(id, sizesOf(plan, page(id).MICRO)).get(id)!)
    const coarse = (id: string) => (page(id).HASSTOP ? [3, 6, 9].map((i) => risk[Math.round((i * (risk.length - 1)) / 12)]) : [0.1, 0.25, 0.5].map((f) => { const l = sizes(id); return l[Math.floor(f * (l.length - 1))] }))
    const n = roles.length, stage = (id: string, sz: string, day = 0): Stage => ({ id, sz, day, most })
    const put = (P: StagePlan, k: number, q: Partial<Stage>): StagePlan => ({ ...P, st: P.st.map((x, i) => (i === k ? { ...x, ...q } : x)) })

    // 1. Every strategy alone, in every stage.
    ids.forEach((id, i) => {
      for (const sz of coarse(id)) top = Math.max(top, measure({ ...first, st: roles.map(() => stage(id, sz)) }).mid)
      tick((0.2 * (i + 1)) / ids.length)
    })
    const lead = [...new Set([0, 1, 2, 3].flatMap((g) => list(g).map((r) => r.P.st[0].id).filter((v, i, l) => l.indexOf(v) === i).slice(0, 4)))]
    // 2. From the best start of each goal, one thing at a time.
    const stops = (k: number) => [...new Set((roles[k] === 'eval' ? [0, 0.375, 0.5, 0.625, 0.75, 1, 1.5] : [0, 0.1, 0.15, 0.25, 0.5, 1]).map((f) => (f ? tidy(f * plan.loss) : 0)))]
    const froms = [...new Set([0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4].map((f) => tidy(f * plan.loss)))]
    const order = n === 3 ? [1, 0, 2] : n === 2 ? [0, 1] : [0], late = () => Date.now() - started > budget
    let part = 0
    for (let round = 0; round < 3 && !late(); round++) for (let g = 0; g < 4; g++) {
      let cur = list(g)[0], v = score(g, cur)
      const attempt = (P: StagePlan) => { const r = measure(P), s = score(g, r); top = Math.max(top, r.mid); if (s > v + 1e-9) { v = s; cur = r } }
      for (const k of order) {
        if (late()) break
        const base = cur.P, tops: [number, StagePlan][] = []
        for (const id of roles[k] === 'eval' ? ids : lead) {
          if (late()) break
          let bv = -Infinity, bq: StagePlan | null = null
          for (const sz of coarse(id)) for (const day of [0, stops(k)[roles[k] === 'eval' ? 3 : 2]]) {
            const Q = put(base, k, { id, sz, day }), s = score(g, measure(Q))
            if (!bq || s > bv) { bv = s; bq = Q }
          }
          tops.push([bv, bq!])
          attempt(bq!)
        }
        for (const [, Q] of tops.sort((x, y) => y[0] - x[0]).slice(0, 2)) {
          if (late()) break
          const q = Q.st[k], l = sizes(q.id), at = l.indexOf(q.sz)
          for (const day of stops(k)) attempt(put(Q, k, { day }))
          for (const sz of l.slice(Math.max(0, at - 2), at + 3)) attempt(put(cur.P.st[k].id === q.id ? cur.P : Q, k, { sz }))
        }
        tick(0.2 + 0.5 * Math.min(1, Math.max((Date.now() - started) / budget, ++part / (3 * 4 * order.length))))
      }
      if (roles.includes('low')) for (const from of froms) if (!late()) attempt({ ...cur.P, from })
      for (const k of keys) if (!late()) attempt({ ...cur.P, fee: k[0] as 's' | 'n', path: k[1] as 's' | 'c' })
      for (const when of whens) if (!late()) attempt({ ...cur.P, when })
    }
    // A plan is judged together with plans one size smaller and bigger in each stage, so a lone lucky size cannot win.
    const steady = (g: number, P: StagePlan) => {
      let t = score(g, measure(P)), c = 1
      P.st.forEach((q, k) => { const l = sizes(q.id), i = l.indexOf(q.sz); for (const j of [i - 1, i + 1]) if (l[j]) { t += score(g, measure(put(P, k, { sz: l[j] }))); c++ } })
      return t / c
    }
    const short6 = [0, 1, 2, 3].flatMap((g) => {
      const l = list(g).slice(0, 10).map((r) => [steady(g, r.P), r.P] as const).sort((x, y) => y[0] - x[0]).slice(0, 6)
      tick(0.7 + 0.01 * (g + 1))
      return l.map((x) => x[1])
    })
    // The last round is a Monte Carlo, as in design/build_plans.js: the best of each goal trade 300 shuffled years, so a plan that only fitted the real order of the days drops out.
    // Safest is judged on its bad year when losses are bigger or half the edge is gone.
    const drawnOf = [...new Set(short6)].map((P, i, l) => {
      const M = marketBook(P, a, b), r = mc(P, M, 300)
      tick(0.74 + (0.04 * (i + 1)) / l.length)
      return { P, M, ...r, tough: -1e9 }
    })
    const usual = Math.max(...drawnOf.map((m) => m.mid))
    for (const m of [...drawnOf].sort((x, y) => y.lo - x.lo).slice(0, 8)) {
      const st = stagesUsed(m.P)
      m.tough = Math.min(m.lo, mc(m.P, marketBook(m.P, a, b, bigger(st)), 300).lo, mc(m.P, m.M, 300, { cut: st.map(() => 0.5) }).lo)
    }
    const FINAL: ((m: (typeof drawnOf)[number]) => number)[] = [(m) => m.mid, (m) => m.tough, (m) => (m.mid < usual / 2 ? m.mid - 1e6 : m.pays), (m) => (m.mid < usual / 2 ? m.mid - 1e6 : -m.fast + m.pays / 1e3)]
    const chosen = FINAL.map((f) => drawnOf.reduce((x, y) => ((y.evals > 12 ? f(y) - 1e9 : f(y)) > (x.evals > 12 ? f(x) - 1e9 : f(x)) ? y : x)).P)
    made.clear()
    tick(0.8)
    // 3. The numbers on the page: the exact ones, in every stretch of years.
    const tried = seen.size, kept = new Map<string, Found>()
    const best = chosen.map((Q, g): Found => {
      const key = JSON.stringify(Q)
      let f = kept.get(key)
      if (!f) {
        const { slip: _, ...P } = Q
        const r = Object.fromEntries(STAGE_WINS.map((q) => { const x = run(Q, win[q][0], win[q][1]); return [q, x.n >= 5 && whole(x.from, x.end, win[q][0], win[q][1]) ? { mid: Math.round(x.mid), lo: Math.round(x.lo), hi: Math.round(x.hi), pays: +x.pays.toFixed(2), fast: Math.round(x.fast), lost: +x.lost.toFixed(4) } : null] })) as Found['r']
        kept.set(key, (f = { P, r, c: {} }))
      }
      tick(0.8 + 0.02 * (g + 1))
      return f
    })
    return { tried, best }
  }
  /** The safety check of each found plan on the years it was picked on. */
  async function judge(found: Searched, slip: number, w: Win, win: Compare['win'], tick: (share: number) => void = () => {}) {
    const list = [...new Set(found.best)]
    for (const [i, f] of list.entries()) {
      const k = await check({ ...f.P, slip }, win[w][0], win[w][1], STAGE_REST[w].map((q) => [win[q][2], win[q][0], win[q][1]]))
      f.c[w] = { verdict: k.verdict, holds: k.holds, n: k.n, mid: Math.round(k.base.mid), lo: Math.round(k.base.lo) }
      tick(0.88 + (0.12 * (i + 1)) / list.length)
    }
    return found
  }
  return { run, account, check, search, judge }
}
