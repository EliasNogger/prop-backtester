// A funded account you type in: what it needs for the next payout, and how accounts like it went from here.
// The payout rules are those of funded() in plan-rules.js; the small functions here only say where it stands today.
import { usd, type FundedRules, type Plan, type PlanRules } from './app'
import { rulesOf } from './prop'
import { cash } from './prop-terms'
import { lastInTime, type MyAccount } from './my-account'

/** amt: taken out of the account, got: what arrived. after: balance just after, null when it was typed in later. */
export type Payout = { d: string; amt: number; got: number; after?: number | null }
/** As kept in the account. balance and floor in dollars as the firm shows them. null: not typed in, worked out. good, best, net: since the last payout. life: best day ever. */
export type Funded = {
  balance: number; floor: number | null; good: number | null; net: number | null; best: number | null; life: number | null
  first: string | null; last: string | null; seen?: string | null
  payouts: Payout[]
  log: { d: string; balance: number; floor: number | null; payout?: boolean; was: Omit<Funded, 'log'> }[]
}

/* Topstep 50K is the app's own plan and has no `rules`. These are the researched Topstep 50K Combine rules of plans/topstep.json
 * (the same plans.py leaves out of the list because of that), written the way plans.py writes them; my-funded.test.ts compares them with that file,
 * and plan-checks.ts proves that money worked out from them equals the app's own Topstep 50K to the cent. */
const loss = { amount: 2000, type: 'eod' as const, lock: 0 }
const news = (cap: number | number[]) => ({ min: 5, kinds: ['cpi', 'ppi', 'jobs', 'fomc', 'presser'], cap })
const topstep = (price: number, act: number, more: Partial<FundedRules>): PlanRules => ({
  steps: [{ target: 3000, days: 2, cons: 0.55, max: null }], loss, daily: null, idle: null, nq: 5, mnq: 50, price, monthly: true, act, reset: price, fixed: null, news: news(3),
  funded: { loss, daily: null, idle: { max: 30, unit: 'days' }, scale: [[1500, 2, 20], [2000, 3, 30], [null, 5, 50]], split: 0.9, tiers: null, basis: 'cycle', min: 125, share: 0.5, buffer: 0, wait: 0, first: 0, later: 0, fresh: null, floor: 0, gross: false, most: null, total: null, fee: 30, live: null, dayCap: null, endGross: null, news: news([1, 1, 3]), days: 5, dayMin: 150, cons: null, cap: [2000], ...more },
})
const S = {}, C = { days: 3, dayMin: null, cons: [0.4], cap: [3000] }
export const TS50: Record<string, PlanRules> = { ss: topstep(49, 149, S), sc: topstep(49, 149, C), ns: topstep(95, 0, S), nc: topstep(95, 0, C) }

/** The plan with rules that have a funded stage, or why there is none. */
export function fundedPlan(plan: Plan): { plan: Plan; why: '' } | { plan: null; why: string } {
  const full = plan.id === 'ts50' ? { ...plan, rules: TS50, comm: [3.78, 1.22] as [number, number] } : plan
  const all = Object.values(full.rules ?? {})
  if (all.some((r) => r.funded && !r.fixed)) return { plan: full, why: '' }
  return { plan: null, why: all.some((r) => r.fixed) ? `This plan has no funded account: passing pays one fixed amount of ${usd(all.find((r) => r.fixed)!.fixed)}.` : 'The payouts of this plan cannot be followed here yet. The Payouts page shows its chances.' }
}
export const fundedRules = (plan: Plan, pay = 's', fee = 's') => rulesOf(plan, pay, fee)?.funded ?? null

export const emptyFunded = (cap: number): Funded => ({ balance: cap, floor: null, good: 0, net: null, best: null, life: null, first: null, last: null, seen: null, payouts: [], log: [] })
/** Missing fields are filled in, so an old or hand-edited entry cannot break the page. Unknown fields stay. */
export const wholeFunded = (f: Partial<Funded> | undefined, cap: number): Funded => {
  const x = { ...emptyFunded(cap), ...(f && typeof f === 'object' ? f : {}) }
  return { ...x, payouts: Array.isArray(x.payouts) ? x.payouts : [], log: Array.isArray(x.log) ? x.log : [] }
}

/** Where it stands, in dollars from the start balance: what funded() takes as `now`, and what had to be assumed. */
export type Stand = {
  b: number; floor: number; good: number; best: number; net: number; life: number; out: number; paid: number
  /** Calendar days since the last payout or the first trade, undefined: not known. */
  ago?: number
  assumed: string[]; wrong: string[]; over: null | 'lost' | 'done'
}
export const paidOut = (f: Funded) => f.payouts.reduce((t, p) => t + p.amt, 0)
/** What the day of a kept entry made. */
const gain = (e: Funded['log'][number]) => e.balance - e.was.balance

export function standFunded(f: Funded, r: FundedRules, plan: Plan, today: string): Stand {
  const $ = cash(plan), cap = plan.cap, assumed: string[] = [], wrong: string[] = [], at = (v: number) => $(v + cap)
  const b = f.balance - cap, paid = f.payouts.length, out = paidOut(f), last = f.payouts.at(-1), amount = r.loss.amount, lock = r.loss.lock ?? Infinity
  if (!(f.balance > 0 && Number.isFinite(f.balance))) wrong.push('Type in the balance.')
  if (f.floor !== null && !Number.isFinite(f.floor)) wrong.push('The floor is not a number.')
  if (f.good !== null && !(Number.isInteger(f.good) && f.good >= 0)) wrong.push('The number of days has to be 0 or more.')
  if (f.payouts.some((p) => !(p.amt > 0 && Number.isFinite(p.got) && /^\d{4}-\d\d-\d\d$/.test(p.d)))) wrong.push('Every payout needs its day and both amounts.')

  // Since the last payout.
  const after = last?.after != null ? last.after - cap : null
  let net = f.net ?? (!paid ? b : after !== null ? b - after : null)
  if (net === null) { wrong.push('Type in the profit since the last payout.'); net = 0 }
  if (f.net === null && paid && after !== null) assumed.push(`Profit since the last payout is taken as the balance now less the balance right after it: ${$(net)}.`)
  const good = f.good ?? 0
  if (f.good === null) assumed.push('The days that count since the last payout are not typed in, so none are counted.')
  const since = last ? f.log.map((_, i) => i).filter((i) => !f.log[i].payout && f.log[i].d > last.d) : f.log.map((_, i) => i).filter((i) => !f.log[i].payout)
  // Profit that no daily entry covers is counted as made in one day: the careful side for a consistency rule.
  const made = since.map((i) => gain(f.log[i])), known = Math.max(0, ...made, net - made.reduce((t, v) => t + v, 0))
  let best = f.best, life = f.life
  if (best === null) {
    best = known
    if (r.cons && r.basis === 'cycle') assumed.push(`The best day since the last payout is not typed in. It is taken as ${$(best)}: profit your daily entries do not cover is counted as one day. That is the careful case; type it in if you know it.`)
  }
  if (life === null) {
    life = Math.max(best, ...f.log.map((_, i) => (f.log[i].payout ? 0 : gain(f.log[i]))))
    if (r.cons && r.basis !== 'cycle') assumed.push(`The best day ever is not typed in. It is taken as ${$(life)}: profit your daily entries do not cover is counted as one day. That is the careful case; type it in if you know it.`)
  }

  const from = last?.d ?? f.first ?? undefined
  const ago = from ? Math.max(0, Math.round((Date.parse(today) - Date.parse(from)) / 864e5)) : undefined
  if (ago === undefined && r.wait > 0) assumed.push('The day of the first trade is not typed in, so the waiting days count from the next trade.')

  // The floor.
  const fixed = paid > 0 && r.floor !== null, gross = r.gross ? out : 0, start = -amount
  let floor = f.floor === null ? NaN : f.floor - cap
  const top = Math.max(0, b, ...f.log.map((x) => x.balance - cap)) + gross
  if (f.floor === null) {
    floor = r.loss.type === 'static' ? start : fixed ? Math.max(r.floor!, start) : Math.max(start, Math.min(lock, top - amount))
    // With nothing above the start there is nothing to assume.
    if (r.loss.type !== 'static' && (top > 0 || paid)) assumed.push(fixed ? `The floor is not typed in. After a payout this plan fixes it, taken as ${at(floor)}. The number your firm shows is safer.` : `The floor is not typed in. It is taken as ${at(floor)}, as if the highest balance so far was ${at(top - gross)}. That is the best case: a higher ${r.loss.type === 'eod' ? 'end-of-day balance' : 'balance, open profit included,'} in between would have put it higher. The number your firm shows is safer.`)
  } else if (!wrong.length) {
    for (const level of [start, lock]) if (Number.isFinite(level) && Math.abs(floor - level) < 0.01) floor = level
    if (floor < start) wrong.push(`The floor cannot be under the starting floor of ${at(start)}.`)
    else if (r.loss.type !== 'static' && !fixed) {
      const least = Math.max(start, Math.min(lock, b + gross - amount))
      if (floor < least - 0.005) { assumed.push(`With this balance the floor is at least ${at(least)}, so that is used instead of the ${at(floor)} typed in.`); floor = least }
    }
  }
  const over = wrong.length ? null : b - floor <= cap * 1e-9 ? 'lost' : (r.most && paid >= r.most) || (r.total && out >= r.total - 1e-6) || (r.endGross && b + out >= r.endGross - 1e-6) ? 'done' : null
  return { b, floor, good, best, net, life, out, paid, ago, assumed, wrong, over }
}

const LOW = 1e-6
/** The payout check of funded(), on where the account stands. amt: what could be taken out, got: what arrives. The floor is the one already raised by the day. */
export function payoutOf(r: FundedRules, x: Stand) {
  const k = x.paid, share = r.cons ? r.cons[Math.min(k, r.cons.length - 1)] : 0, cap = r.cap ? r.cap[Math.min(k, r.cap.length - 1)] : Infinity
  const need = Math.max(0.01, k ? r.later : r.first), whole = r.basis === 'life' ? x.b + x.out : x.net, top = r.basis === 'cycle' ? x.best : x.life
  const next = r.floor === null ? x.floor : Math.max(x.floor, r.floor), room = r.share >= 1 && !r.buffer ? r.loss.amount / 2 : 0
  const amt = Math.min(x.b * r.share, x.b - r.buffer, cap, x.b - next - room, r.fresh ? x.net / r.fresh : Infinity, r.total ? r.total - x.out : Infinity)
  const got = (r.tiers ? r.tiers.reduce((a, [v, q], z) => { const lo = z ? r.tiers![z - 1][0]! : 0; return a + q * Math.max(0, Math.min(x.b, v ?? Infinity) - Math.max(x.b - amt, lo)) }, 0) : amt * r.split) - (r.fee || 0)
  const days = Math.max(0, r.days - x.good), wait = Math.max(0, r.wait - (x.ago ?? 0))
  const profit = Math.max(0, need - x.net), consistency = share && top > share * whole + LOW ? top / share - whole : 0
  return { ok: !days && !wait && x.net >= need - LOW && (!share || top <= share * whole + LOW) && amt >= r.min, amt, got, days, wait, profit, consistency, share, floorAfter: next }
}
/** The state after one more day that makes x, without a payout: the floor moves and the counts grow. */
export function afterDay(r: FundedRules, x: Stand, made: number): Stand {
  const day = r.dayCap ? Math.min(made, r.dayCap) : made, b = x.b + day
  // An intraday floor follows the best point of the day; here that is taken to be where the day started or ended.
  const high = r.loss.type === 'static' ? null : r.loss.type === 'eod' ? b : Math.max(x.b, b)
  const floor = high === null || (x.paid > 0 && r.floor !== null) ? x.floor : Math.max(x.floor, Math.min(r.loss.lock ?? Infinity, high + (r.gross ? x.out : 0) - r.loss.amount))
  return { ...x, b, floor, net: x.net + day, best: Math.max(x.best, day), life: Math.max(x.life, day), good: x.good + (day >= (r.dayMin ?? -Infinity) ? 1 : 0) }
}
/** The smallest extra profit, made without a bigger best day, after which the amount reaches the smallest payout. null: it never does. */
function amountShort(r: FundedRules, x: Stand): number | null {
  const at = (v: number) => payoutOf(r, { ...x, b: x.b + v, net: x.net + v, floor: r.loss.type === 'static' || (x.paid > 0 && r.floor !== null) ? x.floor : Math.max(x.floor, Math.min(r.loss.lock ?? Infinity, x.b + v + (r.gross ? x.out : 0) - r.loss.amount)) }).amt >= r.min - LOW
  if (at(0)) return 0
  if (!at(1e7)) return null
  let lo = 0, hi = 1e7
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m }
  return Math.ceil(hi * 100 - 1e-4) / 100
}

export type TodayFunded = ReturnType<typeof todayFunded>
/** own: your own daily limit, 0 none. */
export function todayFunded(r: FundedRules, f: Funded, x: Stand, own: number, keep: boolean, today: string) {
  const firm = r.daily, limits: { amount: number; ends: boolean; own: boolean }[] = []
  if (firm) limits.push({ amount: firm.amount, ends: firm.hard && !(firm.above && x.b - firm.amount >= -x.b * 1e-9), own: false })
  if (own > 0) limits.push({ amount: own, ends: false, own: true })
  const p = payoutOf(r, x), short = amountShort(r, x), tier = r.scale.find(([v]) => x.b < (v ?? Infinity))!
  const tradeBy = !keep && r.idle && f.last ? lastInTime(f.last, r.idle) : null
  return {
    ...p, short,
    /** Profit still needed, the largest of the three reasons for it. */
    more: short === null ? null : Math.ceil(Math.max(p.profit, p.consistency, short) * 100 - 1e-4) / 100,
    room: Math.round((x.b - x.floor) * 100) / 100, daily: limits.sort((a, b) => a.amount - b.amount)[0] ?? null,
    tradeBy, closed: !!tradeBy && today > tradeBy, nq: tier[1], mnq: tier[2], scales: r.scale.length > 1,
  }
}

/** The account after a day of trading was typed in. floor null: the floor is worked out. */
export function saveFundedDay(f: Funded, r: FundedRules, u: { d: string; balance: number; floor: number | null; traded: boolean }): Funded {
  const same = f.log.findLast((x) => !x.payout && x.d === u.d), { log: _, ...now } = f, was = same?.was ?? now
  const change = Math.round((u.balance - was.balance) * 100) / 100, day = r.dayCap ? Math.min(change, r.dayCap) : change, traded = u.traded
  const add = (v: number | null, by: (v: number) => number) => (v === null || !traded ? v : by(v))
  return {
    ...was, balance: u.balance, floor: u.floor, seen: u.d, last: traded ? u.d : was.last, first: was.first ?? (traded ? u.d : null),
    good: add(was.good, (v) => v + (day >= (r.dayMin ?? -Infinity) ? 1 : 0)), net: add(was.net, (v) => v + day), best: add(was.best, (v) => Math.max(v, day)), life: add(was.life, (v) => Math.max(v, day)),
    log: [...f.log.filter((x) => x !== same), { d: u.d, balance: u.balance, floor: u.floor, was }].sort((a, b) => a.d.localeCompare(b.d)),
  }
}
/** A payout the firm paid: it leaves the balance, the counts since the last one start again, and a plan that fixes the floor does so now. */
export function savePayout(f: Funded, r: FundedRules, plan: Plan, p: { d: string; amt: number; got: number }): Funded {
  const { log: _, ...was } = f, balance = Math.round((f.balance - p.amt) * 100) / 100
  const floor = r.floor === null ? f.floor : Math.max(f.floor ?? -Infinity, r.floor + plan.cap)
  return { ...f, balance, floor, good: 0, net: 0, best: 0, payouts: [...f.payouts, { ...p, after: balance }].sort((a, b) => a.d.localeCompare(b.d)), log: [...f.log, { d: p.d, balance, floor, payout: true, was }] }
}
export function undoFunded(f: Funded): Funded | null {
  const e = f.log.at(-1)
  return e ? { ...e.was, log: f.log.slice(0, -1) } : null
}

/** n: start days tried. paid: another payout before the account is lost. ended: over without one (moved to a live account). days, cal, got, amt: medians of those with a payout. */
export type Ahead = { n: number; paid: number; lost: number; open: number; ended: number; days: number; cal: number; got: number; amt: number }
/** Runs in the calculation page (plan-rules.js): every start day of the chosen years as the next day of this account. ne: average trade taken out. */
export const RUN = `((s,now,ne)=>{const D=points(s);if(D.length<5)return null;const v=PARTS.fundDays(D,s.sz,s,ne),Q=ne&&drawDays(D),L=Q?v.map(x=>Q.map(([d,k])=>[d,x[k][1],x[k][2]])):v;
const all=L[0].map((_,i)=>i).filter(i=>L[0][i][1].length).map(i=>({i,f:funded(L,i,s,now)})),got=all.filter(a=>a.f.pays.length),share=c=>all.filter(c).length/all.length,mid=g=>qtl(got.map(g),.5);
return all.length?{n:all.length,paid:got.length/all.length,lost:share(a=>!a.f.pays.length&&a.f.end=='fail'),open:share(a=>!a.f.pays.length&&a.f.end=='open'),ended:share(a=>!a.f.pays.length&&a.f.end=='done'),days:mid(a=>a.f.pays[0].days),cal:mid(a=>between(L[0][a.i][0],a.f.pays[0].d)+1),got:mid(a=>a.f.pays[0].got),amt:mid(a=>a.f.pays[0].amt)}:null})`
/** The `now` of funded(). days counts from here, so a payout's day number is the trading days from today. */
export const nowOf = (x: Stand) => ({ b: x.b, floor: x.floor, days: 0, good: x.good, best: x.best, net: x.net, life: x.life, out: x.out, paid: x.paid, ...(x.ago === undefined ? {} : { ago: x.ago }) })

/** The account moves on to the funded stage and keeps everything it had. A passed evaluation starts at the first balance; a plan funded at once is the same account and goes on where it is. */
export function startFunded(a: MyAccount, plan: Plan, r: FundedRules): MyAccount {
  const funded = !plan.instant ? emptyFunded(plan.cap) : {
    ...emptyFunded(plan.cap), balance: a.balance, floor: a.floor, good: r.dayMin === null ? a.days : null, best: a.best, life: a.best, first: a.first, last: a.last,
  }
  return { ...a, stage: 'funded', funded }
}
/** Only while nothing was typed into the funded stage. */
export function backToEvaluation(a: MyAccount): MyAccount {
  const { stage: _, funded: __, ...rest } = a
  return rest
}
