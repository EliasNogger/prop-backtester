// One prop plan, every strategy: which one, and with which size, own daily limit, cut, payout and fee choice. Picked on older years, judged on later ones.
import { blocked } from './all-data'
import { cutFor, type Plan, type StrategyInfo } from './app'
import { openCalc, sizesOf, type Files } from './finder-core'
import { LAST } from './last-day'
import { calmSizes, firmLimit, ownLimits, PLANNED, riskTop } from './own-limit'

/** The same three stretches for every strategy, so that they can be compared. pick chooses, judge has no say in it. */
export const YEARS = { pick: ['2020-01-01', '2022-12-31'], judge: ['2023-01-01', LAST] } as const
export type Years = keyof typeof YEARS
/** The two ways to split the years, by the last year picked on. Judging ends on the last day in years.json. */
export const SPLITS = { '2022': YEARS, '2023': { pick: ['2020-01-01', '2023-12-31'], judge: ['2024-01-01', YEARS.judge[1]] } } as const
export type Split = keyof typeof SPLITS
export type Goal = 'money' | 'safe' | 'pass'
/** What can be chosen without touching a strategy's own rules. stop: own daily limit in dollars, '0' none. */
export type Choice = { sz: string; stop: string; cut: '0' | '1'; pay: 's' | 'c'; fee: 's' | 'n' }
/** mid, lo: usual and bad (1 in 10) 12 months after fees; lost: share of 12 months that lose; buys: accounts bought in 12 months; days: median trading days to pass, null: none passed. */
export type Figures = { n: number; pass: number; days: number | null; /** Median calendar days to pass. */ cal?: number | null; mid: number; lo: number; lost: number; buys: number }
export type Found = {
  s: string; choice: Choice
  pick: Figures; judge: Figures
  /** The same choice with the average trade taken out, on the judge years. */
  flip: { pass: number; mid: number } | null
  /** Choices next to this one (one size smaller and larger, all else the same) on the judge years, from low to high for the goal. */
  near: { pass: number; mid: number }[]
}
export type Why = 'hours' | 'few'
/** best: one per strategy and goal. left: strategies not searched, and why. tried: choices worked out. */
export type Best = { best: Record<Goal, Found[]>; left: [string, Why][]; failed: [string, string][]; done: number; total: number; tried: number; finished: boolean }
export type Ask = { plan: Plan; slip: string; keep: '0' | '1'; deal: '0' | '1'; news: '0' | '1'; strategies: StrategyInfo[]; /** Left out: YEARS. */ years?: Stretches }
/** Whether a found choice counts as holding up. Fixed before results were seen: do not loosen it afterwards.
 *  Money made in the usual 12 months of both the pick and the judge years, at most 12 accounts a year in each, and a pass chance at least 10 points above the coin flip on the judge years. */
export function holds(x: Found): boolean {
  return [x.pick, x.judge].every((f) => f.mid > 0 && f.buys <= 12) && !!x.flip && x.judge.pass - x.flip.pass >= 0.1
}

export type How = 'peak' | 'smooth'
/** For the goal "pass" the smallest size often wins by taking a year to do it. A choice whose median calendar time to pass in the pick years is longer, or of which more was still open, is left out. Fixed on 25 December 2026. */
export const PASS_LIMIT = { calendar: 180, open: 1 / 3 }
/** A strategy needs this many days with a trade in the pick years and in the judge years. */
export const MIN_DAYS = 100
/** cal: median calendar days to pass, open: share of evaluations neither passed nor lost when the years end. */
export type Measured = Figures & { cal: number | null; open: number }
/** One choice as measured in the pick years. */
export type Picked = { choice: Choice; pick: Measured }
export type One = { s: string; why: Why | null; best: Partial<Record<Goal, Found>>; tried: number }
export type Stretches = Record<Years, readonly [string, string]>

type Trade = { t: unknown; p: number; m: number; dll?: number }
type Line = [d: string, t: Trade[], gap?: unknown]
type Run = { end: 'pass' | 'fail' | 'open'; path: number[]; d0: string; d1: string; /** Closed for its time or a pause, so it cannot be reset. */ shut?: boolean; rounds?: unknown[] }
type S = { per: Years; sz: string; slip: string; stop: string; rk: string; fz: string; path: string; fee: string; when: string }
type Price = { price: number | null; monthly: boolean; act: number; reset: number | null; resets?: number; fixed: number | null; funded: object | null }
/** The calculation's own functions (design/funded.js, log.js, plan-rules.js). Nothing is worked out here that they can. */
type Page = {
  points: (s: S) => Line[]; run: (D: Line[], i: number) => Run; slot: (X: object, i: number, until: string) => { net: number; evals: number }
  drawDays: (D: Line[]) => [string, number][]; addDays: (d: string, n: number) => string; qtl: (a: number[], f: number) => number
  setCut: (on: boolean) => void; HASMFE: boolean; MICRO: boolean; PLAN: { id: string; mnq: number }; VEST: boolean; FEES: Record<string, object>
  funded: (L: Line[][], i: number, s: S) => object; vestAcc: (V: Line[], i: number, s: S) => object
  sized: (D: Line[], sz: string, cap: number, s: S, ne?: number) => Line[]; FUND: { scale: [number, number][] }
  PARTS: { evalDays: (D: Line[], sz: string, s: S, ne?: number) => Line[]; fundDays: (D: Line[], sz: string, s: S, ne?: number) => Line[][]; of: (s: S) => Price } | null
}
/** The middle one, or the average of the two in the middle, as on the other pages (median in prop.ts). */
const median = (v: number[]) => { const a = v.sort((x, y) => x - y), n = a.length; return (a[n >> 1] + a[(n - 1) >> 1]) / 2 }
const PAGE = '({points,run,slot,drawDays,addDays,qtl,setCut,HASMFE,MICRO:!!MICRO,PLAN,VEST,FEES,funded,vestAcc,sized,FUND,PARTS})'

/** The date arithmetic of funded.js, remembered. A search asks the same few thousand questions millions of times, and most of its time went into them. */
const MEMO = `for(const k of['addMonths','addDays','between']){const f=eval(k),m=new Map;eval(k+'=(a,b)=>{let x=m.get(a);if(x===undefined)m.set(a,x=new Map);let v=x.get(b);if(v===undefined)x.set(b,v=f(a,b));return v}')}`

const same = (a: Line[], b: Line[]) => a.every(([, t], i) => t.length === b[i][1].length && t.every((x, k) => { const y = b[i][1][k]; return x.p === y.p && x.m === y.m && x.dll === y.dll }))
/** Where an equal list already stands, or the place the new one is put. */
function place<T>(list: T[], is: (x: T) => boolean, make: () => T) {
  const i = list.findIndex(is)
  return i >= 0 ? i : list.push(make()) - 1
}
type Money = Pick<Figures, 'mid' | 'lo' | 'lost' | 'buys'> | null

/** One strategy on one plan, ready to work out any choice in any stretch of years. Days, evaluations and funded accounts are shared between the choices that have them in common.
 *  onMeasure: told every time a choice is worked out, for the tests. */
export function openOne(files: Files, info: StrategyInfo, plan: Plan, ask: Ask, years: Stretches = YEARS, onMeasure?: (y: Years, c: Choice) => void) {
  const code = openCalc(files, info.id, plan, { s: info.id, per: [], slip: ask.slip, keep: ask.keep, deal: ask.deal, news: ask.news, cut: '0' })
  code(`inPer=(d,id)=>{const r=${JSON.stringify(years)}[id];return d>=r[0]&&d<=r[1]}`)
  code(MEMO)
  const P = code(PAGE) as Page, rules = P.PARTS, inst = !!plan.instant
  if (!plan.rules && P.PLAN.id !== plan.id) throw new Error('This plan is only for Nasdaq logs.')
  const set = (c: Choice, per: Years): S => ({ per, sz: c.sz, slip: ask.slip, stop: c.stop, rk: '0', fz: 'same', path: c.pay, fee: c.fee, when: plan.inst ? '1' : 'a' })

  // Where the firm's daily limit ends the account, an own one below it is always kept and no size usually risks more than it.
  const top = riskTop(plan), sizes = Number.isFinite(top) ? calmSizes(sizesOf(plan, P.MICRO), top, (code(PLANNED) as (s: object) => number)({ per: 'pick', slip: ask.slip })) : sizesOf(plan, P.MICRO)
  const keys = plan.rules ? Object.keys(plan.rules) : plan.inst ? ['ss'] : ['ss', 'sc', 'ns', 'nc']
  const cuts: Choice['cut'][] = cutFor(plan, { facts: { hasMfe: P.HASMFE } } as StrategyInfo).why ? ['0'] : ['0', '1']
  // None, a half and a quarter of the loss limit, as Smart settings try. A limit at or above the firm's own does nothing.
  const own = ownLimits(plan, info).length ? ['0', ...[2, 4].map((v) => String(Number((plan.loss / v).toFixed(6)))), ...(Number.isFinite(top) ? [String(top)] : [])].filter((v, i, l) => l.indexOf(v) === i) : ['0']
  const stopsOf = new Map(keys.map((k) => { const firm = firmLimit(plan, k[1], k[0]); return [k, own.filter((v) => (v === '0' ? !Number.isFinite(top) : Number(v) <= top && (firm === null || Number(v) < firm)))] }))
  const priced = keys.filter((k) => !rules || rules.of(set({ sz: sizes[0], stop: '0', cut: '0', fee: k[0] as Choice['fee'], pay: k[1] as Choice['pay'] }, 'pick')).price !== null)
  if (!priced.length) throw new Error('The price of this plan is not known.')
  const choices = sizes.flatMap((sz) => own.flatMap((stop) => cuts.flatMap((cut) => priced.filter((k) => stopsOf.get(k)!.includes(stop)).map((k): Choice => ({ sz, stop, cut, fee: k[0] as Choice['fee'], pay: k[1] as Choice['pay'] })))))

  const points = new Map<Years, Line[]>()
  const pointsOf = (y: Years) => points.get(y) ?? points.set(y, P.points(set(choices[0], y))).get(y)!
  const later = new Map<string, string>()
  const yearOn = (d: string) => later.get(d) ?? later.set(d, P.addDays(d, 365)).get(d)!

  type Ev = { V: Line[]; runs: Map<string, { E: Run[]; as: number; pass: Pick<Measured, 'n' | 'pass' | 'days' | 'cal' | 'open'> | null }> }
  type Fu = { rule: string; L: Line[][]; F: object[] }
  // What one size has worked out, for one stretch of years. Only the latest one is kept.
  // An account slot only looks at how each evaluation ended, whether it can be reset, and after how many days, so choices that agree on that share its result.
  const ends = new Map<string, number>()
  let at = '', evs: Ev[] = [], fus: Fu[] = [], money = new Map<string, Money>(), days = new Map<string, Line[]>(), funds = new Map<string, Line[][]>()

  function measure(c: Choice, y: Years, ne = 0): Measured | null {
    onMeasure?.(y, c)
    const s = set(c, y), key = `${y}|${c.sz}|${ne}`
    if (key !== at) { at = key; evs = []; fus = []; money = new Map(); days = new Map(); funds = new Map() }
    P.setCut(c.cut === '1')
    const D0 = pointsOf(y)
    if (D0.length < 5) return null
    const Q = ne ? P.drawDays(D0) : null, D = (Q ?? D0) as Line[]
    const line = (v: Line[]): Line[] => (Q ? Q.map(([d, k]) => [d, v[k][1], v[k][2]]) : v)
    const of = (sz: string, cap: number) => line(P.sized(D0, sz, cap, s, ne))
    let raw = days.get(c.stop)
    if (!raw) days.set(c.stop, (raw = rules ? rules.evalDays(D0, c.sz, s, ne) : P.sized(D0, c.sz, P.PLAN.mnq, s, ne)))
    const vi = place(evs, (e) => same(e.V, line(raw!)), () => ({ V: line(raw!), runs: new Map() })), { V, runs } = evs[vi]
    let ran = runs.get(c.cut)
    if (!ran) {
      // For the coin flip the pass share comes from the days with a trade, drawn again, as in the plan finder.
      const trading = raw.filter((d) => d[1].length), filled = ne ? P.drawDays(trading).map(([d, k]): Line => [d, trading[k][1], trading[k][2]]) : trading
      const E = inst && plan.rules ? [] : D.map((_, i) => P.run(V, i))
      let pass = null
      if (trading.length >= 5) {
        const A = !ne && filled.length === V.length && E.length ? E : filled.map((_, i) => P.run(filled, i))
        const won = A.filter((a) => a.end === 'pass'), mid = (v: number[]) => (v.length ? median(v) : null)
        pass = { n: trading.length, pass: won.length / A.length, open: A.filter((a) => a.end === 'open').length / A.length, days: mid(won.map((a) => a.path.length - 1)), cal: mid(won.map((a) => (Date.parse(a.d1) - Date.parse(a.d0)) / 864e5 + 1)) }
      }
      const sig = E.map((a) => a.end[0] + (a.shut ? 'x' : '') + (a.rounds?.length ? 'r' : '') + a.path.length).join()
      runs.set(c.cut, (ran = { E, as: ends.get(sig) ?? ends.set(sig, ends.size).get(sig)!, pass }))
    }
    if (!ran.pass) return null
    const price = rules?.of(s), rule = rules ? JSON.stringify(price!.funded) + c.pay : P.VEST ? `v${vi}` : c.pay
    let L = P.VEST ? [V] : funds.get(c.stop + rule)
    if (!L) funds.set(c.stop + rule, (L = rules ? rules.fundDays(D0, c.sz, s, ne).map(line) : P.FUND.scale.map(([, cap]) => of(c.sz, 10 * cap))))
    const li = place(fus, (f) => f.rule === rule && f.L.length === L!.length && f.L.every((x, i) => same(x, L![i])), () => ({ rule, L: L!, F: [] }))
    // Vest has no evaluation: there the account follows the days themselves.
    const paid = `${P.VEST ? vi : ran.as}|${li}|${price ? [price.price, price.monthly, price.act, price.fixed, price.reset, price.resets] : c.fee}`
    let got = money.get(paid)
    if (got === undefined) {
      const { F: made, L: levels } = fus[li], F = (i: number) => (made[i] ??= P.VEST ? P.vestAcc(V, i, s) : P.funded(levels, i, s))
      const X = rules ? { D, E: ran.E, F, s } : { D, E: ran.E, F, fee: P.FEES[c.fee] }
      const end = P.addDays(D[D.length - 1][0], 1), Y: { net: number; evals: number }[] = []
      for (let i = 0; i < D.length; i++) { const until = yearOn(D[i][0]); if (until <= end) Y.push(P.slot(X, i, until)) }
      const net = Y.map((x) => x.net)
      money.set(paid, (got = Y.length ? { mid: P.qtl(net, 0.5), lo: P.qtl(net, 0.1), lost: net.filter((v) => v < 0).length / net.length, buys: Y.reduce((t, x) => t + x.evals, 0) / Y.length } : null))
    }
    return got && { ...ran.pass, ...got }
  }
  /** The average trade taken out, on the judge years. */
  const flip = (c: Choice) => { const m = measure(c, 'judge', 1); return m && { pass: m.pass, mid: m.mid } }
  /** Days with a trade in the log in one stretch of years. */
  const logged = (y: Years) => pointsOf(y).length
  return { choices, sizes, measure, flip, logged }
}

const near = (rows: Map<string, Picked>, sizes: string[], c: Choice) => [-1, 1].flatMap((step) => { const sz = sizes[sizes.indexOf(c.sz) + step]; const x = sz === undefined ? undefined : rows.get(keyOf({ ...c, sz })); return x ? [x] : [] })
export const keyOf = (c: Choice) => [c.sz, c.stop, c.cut, c.pay, c.fee].join('|')
const scores = (p: Measured, goal: Goal) => (goal === 'money' ? [p.mid] : goal === 'safe' ? [-p.lost, p.lo] : [p.pass, p.mid])
/** The choice for a goal, from the pick years alone. peak: the best one. smooth: each is scored with the average of itself and the sizes next to it. Ties keep the earlier one. */
export function pickFrom(list: Picked[], sizes: string[], goal: Goal, how: How): Choice | null {
  const rows = new Map(list.map((x) => [keyOf(x.choice), x]))
  const eligible = goal === 'pass' ? list.filter(({ pick: p }) => p.pass > 0 && p.cal! <= PASS_LIMIT.calendar && p.open <= PASS_LIMIT.open + 1e-9) : list
  // More than one new account a month is not a plan anyone would follow, so those only count when there is nothing else.
  const few = eligible.filter((x) => x.pick.buys <= 12)
  let best: Picked | null = null, top: number[] = []
  for (const x of few.length ? few : eligible) {
    const all = how === 'smooth' ? [x, ...near(rows, sizes, x.choice)].map((y) => scores(y.pick, goal)) : [scores(x.pick, goal)]
    const score = all[0].map((_, k) => all.reduce((t, v) => t + v[k], 0) / all.length)
    const k = score.findIndex((v, i) => Math.abs(v - top[i]) > 1e-9)
    if (!best || (k >= 0 && score[k] > top[k])) { best = x; top = score }
  }
  return best?.choice ?? null
}

const figures = ({ n, pass, days, cal, mid, lo, lost, buys }: Measured): Figures => ({ n, pass, days, cal, mid, lo, lost, buys })
/** Every choice for one strategy on one plan: all of them in the pick years, and in the other years only those picked, their neighbours and the coin flip. */
export function scanOne(files: Files, info: StrategyInfo, plan: Plan, ask: Pick<Ask, 'slip' | 'keep' | 'deal' | 'news' | 'years'>, how: How = 'peak', onMeasure?: (y: Years, c: Choice) => void): One {
  const none = (why: Why): One => ({ s: info.id, why, best: {}, tried: 0 })
  if (blocked(info, plan).length) return none('hours')
  const one = openOne(files, info, plan, ask as Ask, ask.years, onMeasure)
  if (one.logged('pick') < MIN_DAYS || one.logged('judge') < MIN_DAYS) return none('few')
  const list = one.choices.flatMap((choice): Picked[] => { const pick = one.measure(choice, 'pick'); return pick ? [{ choice, pick }] : [] })
  if (!list.length) return none('few')
  const picks = GOALS.map((goal) => [goal, pickFrom(list, one.sizes, goal, how)] as const)
  const rows = new Map(list.map((x) => [keyOf(x.choice), x])), done = new Map<string, Omit<Found, 'near'> | null>(), judged = new Map<string, Measured | null>()
  const judge = (c: Choice) => judged.get(keyOf(c)) ?? judged.set(keyOf(c), one.measure(c, 'judge')).get(keyOf(c))!
  const best: One['best'] = {}
  for (const [goal, choice] of picks) {
    if (!choice) continue
    const id = keyOf(choice)
    if (!done.has(id)) {
      const j = judge(choice)
      done.set(id, j && { s: info.id, choice, pick: figures(rows.get(id)!.pick), judge: figures(j), flip: one.flip(choice) })
    }
    const found = done.get(id)
    if (!found) continue
    const next = near(rows, one.sizes, choice).flatMap((x) => { const m = judge(x.choice); return m ? [{ pass: m.pass, mid: m.mid }] : [] })
    best[goal] = { ...found, near: next.sort((a, b) => (goal === 'pass' ? a.pass - b.pass : a.mid - b.mid)) }
  }
  return { s: info.id, why: null, best, tried: list.length }
}
export const GOALS: Goal[] = ['money', 'safe', 'pass']
