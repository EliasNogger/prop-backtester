// Prop accounts, worked out by the prop-firm simulator (src/propsim) on the strategy's real trading days.
import { calc } from './calc'
import type { Plan, PlanRules, Settings } from './app'
import type { Standing } from './my-account'
import { Rng } from './propsim/engine/rng'
import { resolveSteps, simulateStep, type DrawdownTracker } from './propsim/engine/attempt'
import { simulateFunded } from './propsim/engine/funded'
import { simulate } from './propsim/engine/simulate'
import { StationaryBootstrapSampler } from './propsim/bootstrap/block'
import type { Pause, TradeSource } from './propsim/engine/trades'
import { ChallengeSpecSchema, type ChallengeSpecInput } from './propsim/spec/challenge'
import type { SimOptionsInput } from './propsim/spec/options'
import type { SimResult } from './propsim/spec/result'

/** One trading day: its date and every trade's result, worst and best open result in dollars, after size, costs and daily limits that only stop the day. */
export type Trade = [result: number, low: number, high?: number, /** Best open result after costs. Only with "Cut winners". */ best?: number | null, /** The trade's own worst open result, where several can be open at once. Only looked at when a winner is cut. */ own?: number | null, /** For floors that rise during a trade: best so far, lowest after it, best after costs, in order (ways-rules.js). */ way?: [best: number, low: number, net: number][]]
export type Day = { d: string; t: Trade[]; /** The pause since the trading day before it. */ pause?: Pause }
const DAY = 864e5, EPOCH_MONDAY = 4 // 5 Jan 1970
/** From one date to a later one. Monday to Friday count as trading days, holidays too. */
export const pauseOf = (a: string, b: string): Pause => {
  const x = Date.parse(a) / DAY, y = Date.parse(b) / DAY, week = (v: number) => Math.floor((v - EPOCH_MONDAY) / 7), work = (v: number) => week(v) * 5 + Math.min(5, v - EPOCH_MONDAY - week(v) * 7 + 1)
  return { days: y - x, tradingDays: work(y) - work(x), weeks: week(y) - week(x), months: (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) }
}
export const withPauses = (days: Day[]): Day[] => days.map((x, i) => (i ? { ...x, pause: pauseOf(days[i - 1].d, x.d) } : x))
export const loadDays = async (set: Settings, extra: object = {}): Promise<Day[]> =>
  (await calc<[string, Trade[]][]>(set, 'daysOf(s).map(([d,x])=>[d,x.map(tradeOf)])', extra)).map(([d, t], i, a) => ({ d, t, ...(i ? { pause: pauseOf(a[i - 1][0], d) } : {}) }))
/** The same days with the average trade taken out: the coin flip. */
export function flipped(days: Day[]): Day[] {
  const all = days.flatMap((x) => x.t)
  const mean = all.reduce((a, t) => a + t[0], 0) / all.length
  return days.map((x) => ({ ...x, t: x.t.map(([p, m, h = 0, b, own, way]): Trade => {
    const t: Trade = [p - mean, Math.min(m, p - mean, 0), Math.max(h, p - mean)]
    if (b != null) t[3] = Math.max(b - mean, p - mean)
    if (b != null && own != null) t[4] = Math.min(own, p - mean)
    if (way) { t[3] ??= null; t[4] ??= null; t[5] = way }
    return t
  }) }))
}

/** Topstep's payout rules read from help.topstep.com on December 23, 2026 (see design/funded.js). */
const PAYOUT = {
  s: { minWinningDays: 5, winningDayMinProfit: 150, maxPayoutPctOfProfit: 50, maxPayoutAmount: 2000 },
  c: { minWinningDays: 3, winningDayMinProfit: 0, maxPayoutPctOfProfit: 50, maxPayoutAmount: 3000, consistencyMaxBestDayPct: 40 },
} as const
/** The rules for a payout and fee choice. A choice the plan does not have falls back to its usual one. */
export const rulesOf = (plan: Plan, pay: string, fee: string): PlanRules | null =>
  plan.rules ? (plan.rules[fee + pay] ?? plan.rules['s' + pay] ?? plan.rules[fee + 's'] ?? Object.values(plan.rules)[0]) : null
const lossRule = ({ amount, type, lock }: PlanRules['loss']) =>
  type === 'static' ? ({ amount, mode: 'static-initial' } as const)
    : type === 'eod' ? ({ amount, mode: 'trailing-realized-eod', locksAtInitial: lock !== null, lockOffsetAmount: lock ?? 0 } as const)
      : lock === null ? ({ amount, mode: 'trailing-intraday-unrealized' } as const) : ({ amount, mode: 'trailing-locks-at-initial', lockOffsetAmount: lock } as const)
/** One of our plans as a rule set for the simulator. The parts of a payout policy it does not know are only in plan-rules.js. */
export function ruleSet(plan: Plan, pay: 's' | 'c', fee: 's' | 'n'): ChallengeSpecInput {
  const r = rulesOf(plan, pay, fee)
  if (r) {
    const f = r.funded, hard = (d: PlanRules['daily']) => (d?.hard ? { amount: d.amount, onlyBelowInitial: !!d.above } : null)
    const steps = plan.instant ? [{ target: plan.goal, days: 1, cons: null, max: null }] : r.steps
    return {
      challengeId: plan.id, name: plan.name, productType: 'futures', accountSize: plan.cap, dailyLoss: hard(r.daily), maxLoss: lossRule(r.loss),
      steps: steps.map((s) => ({ profitTargetAmount: s.target, minTradingDays: s.days, inactivity: r.idle, ...(s.cons ? { consistency: { maxBestDayProfitPct: s.cons * 100 } } : {}) })),
      fees: { price: r.price ?? 0, billing: r.monthly ? 'monthly' : 'one-time', activationFee: r.act, ...(!r.monthly && r.resets == null && r.reset !== null && r.reset < (r.price ?? 0) ? { resetFee: r.reset } : {}) },
      funded: f ? {
        profitSplitPct: f.split * 100, payoutFrequency: 'on-demand', firstPayoutMinDays: f.wait, inactivity: f.idle, dailyLoss: hard(f.daily), maxLoss: lossRule(f.loss),
        payoutRules: { minWinningDays: f.days, winningDayMinProfit: f.dayMin ?? 0, bufferAmount: f.buffer, maxPayoutPctOfProfit: f.share * 100, ...(f.cap ? { maxPayoutAmount: f.cap[0] } : {}), ...(f.cons ? { consistencyMaxBestDayPct: f.cons[0] * 100 } : {}) },
      } : { profitSplitPct: 100, payoutFrequency: 'on-demand' },
    }
  }
  const loss = plan.trail
    ? ({ amount: plan.loss, mode: 'trailing-realized-eod', locksAtInitial: true } as const)
    : ({ amount: plan.loss + 2e-9 * plan.cap, mode: 'static-initial' } as const) // Vest ends an account only below its floor, not on it
  return {
    challengeId: plan.id, name: plan.name, productType: 'futures', accountSize: plan.cap, dailyLoss: null, maxLoss: loss,
    steps: [{ profitTargetAmount: plan.goal, minTradingDays: plan.trail ? 2 : 1, ...(plan.cons ? { consistency: { maxBestDayProfitPct: plan.cons * 100 } } : {}) }],
    fees: plan.inst ? { price: plan.fee ?? 0 } : fee === 's' ? { price: 49, billing: 'monthly', activationFee: 149 } : { price: 95, billing: 'monthly', activationFee: 0 },
    funded: { profitSplitPct: (plan.split ?? 0.9) * 100, payoutFrequency: 'on-demand', ...(plan.inst ? {} : { payoutRules: PAYOUT[pay], inactivity: plan.kept ? null : { max: 30, unit: 'days' as const } }) },
  }
}

const NONE: Trade[] = []
/** Gives the simulator whole real days: in order from a start day, or drawn at random in runs of about `block` days. */
class DaySource implements TradeSource {
  readonly wholeDay = true
  private readonly days: Day[]
  private readonly pick: StationaryBootstrapSampler | null
  private i = 0
  private k = 0
  private now = NONE
  private pause: Pause | null = null
  constructor(days: Day[], block: number | null, from = 0) {
    this.days = days
    this.pick = block === null ? null : new StationaryBootstrapSampler(days.map((_, i) => i), block)
    this.i = from
  }
  reset() {
    this.pick?.reset()
  }
  nextDayTradeCount(rng: Rng) {
    const day = this.days[this.pick ? this.pick.next(rng) : this.i++]
    this.now = day?.t ?? NONE
    this.pause = day?.pause ?? null
    this.k = 0
    return this.now.length
  }
  lastPause() {
    return this.pause
  }
  nextTradeR() {
    return this.now[this.k++][0]
  }
  lastTradeHigh() {
    return this.now[this.k - 1][2] ?? 0
  }
  lastTradeLow() {
    return this.now[this.k - 1][1]
  }
  lastTradeBest() {
    return this.now[this.k - 1][3] ?? null
  }
  lastTradeOwnLow() {
    return this.now[this.k - 1][4] ?? 0
  }
  lastTradeWay() {
    return this.now[this.k - 1][5] ?? null
  }
}

export type Start = { d0: string; d1: string; end: 'pass' | 'fail' | 'open'; days: number; path: number[]; floor: number[]; rounds?: number[]; why?: 'floor' | 'daily' | 'time' | 'idle' }
/** One evaluation started on every real trading day, traded on what really came next. Balances are measured from the start. */
export function everyStart(days: Day[], plan: Plan, st?: Standing): Start[] {
  const rng = new Rng(1), steps = resolveSteps(simulateSpec(plan)), round = st ? st.round - 1 : 0, first = steps[round].rules.max.amount
  // Some evaluations close after a number of calendar days. Rounds start again at the first balance.
  const most = steps.map((_, k) => (plan.instant ? null : (rulesOf(plan, 's', 's')?.steps[k].max ?? null)))
  const ends = most.map((max, k) => { const m = max && k === round ? max - (st?.used ?? 0) : max; return m ? days.map((x, i) => { const stop = Date.parse(x.d) + m * 864e5; let j = i; while (j < days.length && Date.parse(days[j].d) < stop) j++; return j }) : null })
  return days.map((x, i) => {
    const path = [st?.profit ?? 0], floor = [st?.floor ?? -first], rounds: number[] = [], dd: DrawdownTracker = { peak: plan.cap, maxDrawdown: 0 }
    let at = i, end: Start['end'] = 'pass', why: Start['why']
    for (let k = round; k < steps.length; k++) {
      const step = steps[k], stop = ends[k]?.[at] ?? days.length
      if (stop <= at) { end = 'open'; break }
      const r = simulateStep(step, new DaySource(days, null, at), ONE, rng, plan.cap, stop - at, dd, { day: (b, f) => { path.push(b - plan.cap); floor.push(f - plan.cap) } }, st && k === round ? standpoint(plan, st) : undefined)
      at += r.daysUsed
      if (r.passed) { rounds.push(path.length - 1); continue }
      end = r.failReason === 'abandoned' && stop === days.length ? 'open' : 'fail'
      if (end === 'fail') why = r.failReason === 'daily-loss' ? 'daily' : r.failReason === 'max-loss' ? 'floor' : r.failReason === 'inactivity' ? 'idle' : 'time'
      break
    }
    return { d0: x.d, d1: days[Math.min(at, days.length) - 1].d, end, days: at - i, path, floor, ...(why ? { why } : {}), ...(steps.length > 1 ? { rounds } : {}) }
  })
}
const ONE = { mode: 'fixed-amount', value: 1 } as const
const standpoint = (plan: Plan, st: Standing) => ({ balance: plan.cap + st.profit, floor: plan.cap + st.floor, best: st.best, tradingDays: st.days })
/** The coin flip: 2,000 evaluations on randomly drawn days of the same trades with their average taken out. */
export function coinFlip(days: Day[], plan: Plan, paths = 2000, st?: Standing): Start[] {
  const steps = resolveSteps(simulateSpec(plan)), rng = new Rng(7), source = new DaySource(flipped(days), 1)
  const round = st ? st.round - 1 : 0, span = (Date.parse(days.at(-1)!.d) - Date.parse(days[0].d)) / 864e5 + 1, max = plan.instant ? null : rulesOf(plan, 's', 's')?.steps[round].max
  const within = (m: number) => (max ? Math.max(1, Math.round((m * days.length) / span)) : 1500), limit = within(max ?? 0), rest = st?.used && max ? within(max - st.used) : limit
  return Array.from({ length: paths }, () => {
    source.reset()
    let n = 0, end: Start['end'] = 'pass'
    for (let k = round; k < steps.length; k++) {
      const r = simulateStep(steps[k], source, ONE, rng, plan.cap, k === round ? rest : limit, { peak: plan.cap, maxDrawdown: 0 }, undefined, st && k === round ? standpoint(plan, st) : undefined)
      n += r.daysUsed
      if (!r.passed) { end = r.failReason === 'abandoned' && !max ? 'open' : 'fail'; break }
    }
    return { d0: '', d1: '', end, days: n, path: [], floor: [] }
  })
}
const simulateSpec = (plan: Plan) => ChallengeSpecSchema.parse(ruleSet(plan, 's', 's'))

/** Many random journeys: evaluations until one passes, then the funded account, with fees and payouts. */
export const monteCarlo = (days: Day[], plan: Plan, set: Settings, options: SimOptionsInput = {}, block = 10): SimResult => {
  // Calendar days a round may take, in days with a trade.
  const spec = ruleSet(plan, set.pay, set.fee), most = plan.instant ? null : rulesOf(plan, set.pay, set.fee)?.steps, span = (Date.parse(days.at(-1)!.d) - Date.parse(days[0].d)) / DAY + 1
  return simulate(
    { ...spec, steps: spec.steps.map((x, i) => (most?.[i]?.max ? { ...x, maxDays: Math.max(1, Math.round((most[i].max! * days.length) / span)) } : x)) },
    { kind: 'parametric', winRate: 0.5, avgWinR: 1, tradesPerDay: 1, risk: { mode: 'fixed-amount', value: 1 } }, // not used: the days below replace it
    { paths: 2000, seed: 42, fundedHorizonDays: 252, unlimitedStepDayCap: 1500, ...options },
    new DaySource(days, block),
  )
}

export const median = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y), n = b.length
  return n ? (b[n >> 1] + b[(n - 1) >> 1]) / 2 : NaN
}
export function summary(a: Start[]) {
  const n = a.length, share = (e: Start['end']) => a.filter((x) => x.end === e).length / n, won = a.filter((x) => x.end === 'pass')
  return { n, pass: share('pass'), fail: share('fail'), open: share('open'), days: median(won.map((x) => x.days)), calendar: median(won.map((x) => (Date.parse(x.d1) - Date.parse(x.d0)) / 864e5 + 1)) }
}
/** Trading days until the first payout of a funded account started on every day, null when it was lost before one. Only used to check plan-rules.js. */
export const firstPayouts = (days: Day[], plan: Plan) => {
  const spec = simulateSpec(plan), rng = new Rng(1)
  return days.map((_, i) => simulateFunded(spec, new DaySource(days, null, i), ONE, rng, days.length - i).firstPayoutDay)
}
