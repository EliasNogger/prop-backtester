// A real prop account you type in: where it stands today, and what usually comes next from there.
import { day, pc, type Idle, type Plan, type Settings } from './app'
import { coinFlip, everyStart, pauseOf, rulesOf, ruleSet, summary, type Day, type Start } from './prop'
import { cash } from './prop-terms'
import { resolveSteps } from './propsim/engine/attempt'
import { ChallengeSpecSchema } from './propsim/spec/challenge'
import type { Funded } from './my-funded'

/** As kept in dashboard/my_accounts.json. Amounts are what the firm's own page shows, in dollars. */
export type MyAccount = {
  id: string; name: string
  /** The plan and how the account is traded. pay and fee are the plan's versions; none: standard. The sidebar is not followed. */
  plan: string; s: string; sz: string; stop: string; cut: '0' | '1'; keep: '0' | '1'
  pay?: 's' | 'c'; fee?: 's' | 'n'
  /** 1 for the first round. A new round starts at the first balance again. */
  round: number
  balance: number
  /** The balance at which the account is lost, as the firm shows it now. null: not typed in, worked out from the balance. */
  floor: number | null
  /** The best day of this round so far. 0: none. null: not typed in. */
  best: number | null
  /** Days with a trade in this round so far. */
  days: number
  /** First and latest day with a trade in this round. */
  first: string | null; last: string | null
  /** The latest day a balance was typed in for, with a trade or not. */
  seen?: string | null
  /** Every balance typed in, oldest first. r: its round. was: the account before it, to type that day again or undo it. */
  log: { d: string; balance: number; floor: number | null; r?: number; was?: Before }[]
  /** 'funded': the evaluation is over (or the plan is funded at once and paid out) and `funded` is followed. The rest is kept as history. */
  stage?: 'funded'
  funded?: Funded
}
type Before = Pick<MyAccount, 'balance' | 'floor' | 'best' | 'days' | 'first' | 'last' | 'seen'>
type Field = 'round' | 'balance' | 'floor' | 'best' | 'days'
/** The same, checked and counted from the start balance: what the calculation needs. */
export type Standing = { round: number; profit: number; floor: number; best: number; days: number; /** What had to be assumed, in plain words for the page. */ assumed: string[]; /** Not empty: nothing can be worked out, and why. */ wrong: string[]; over: 'lost' | 'passed' | null; /** wrong, by the field it is about. */ fields?: Partial<Record<Field, string>>; /** Every goal of this round is met: the round to set the account to. */ next?: number; /** Calendar days of a round with limited time already gone by. */ used?: number }
export type TodayRules = {
  /** Dollars until the account is lost, and until a daily limit (the firm's or your own) stops today, null: no such limit. */
  room: number; daily: { amount: number; ends: boolean; own: boolean } | null
  /** Profit from the start the round needs now, raised by consistency when a day was too big, and what is still missing. */
  need: number; left: number; raised: boolean
  /** The most today can make without raising the target. null: no consistency rule. */
  most: number | null
  /** What today would have to make to pass today, null: not possible today, and why not. */
  now: number | null; notNow: string
  minDaysLeft: number
  /** Last calendar day to trade before the firm closes the account for not trading, and the end of a round with limited time. null: no such rule or date unknown. */
  tradeBy: string | null; endsOn: string | null
}
export type FromHere = { starts: Start[]; pass: number; fail: number; open: number; days: number; calendar: number; n: number; /** The same account with the average trade taken out. */ flip: number; }
export type Work = {
  standing: (a: MyAccount, plan: Plan, today?: string) => Standing
  todayRules: (a: MyAccount, st: Standing, plan: Plan, set: Settings, date: string) => TodayRules
  fromHere: (days: Day[], plan: Plan, st: Standing) => FromHere
}

const DAY = 864e5
const add = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10)
const weekend = (d: string) => new Date(d).getUTCDay() % 6 === 0
const nextDay = (d: string) => { let x = add(d, 1); while (weekend(x)) x = add(x, 1); return x }
const roundsOf = (plan: Plan, pay: 's' | 'c' = 's', fee: 's' | 'n' = 's') => resolveSteps(ChallengeSpecSchema.parse(ruleSet(plan, pay, fee)))
/** Calendar days a round may take, null: no limit. */
const timeOf = (plan: Plan, k: number) => (plan.instant ? null : (rulesOf(plan, 's', 's')?.steps[k].max ?? null))

/** A plan named by its target has no account size (the simulator gives it one): the firm shows profit, not a balance. */
export const noSize = (plan: Plan) => !!plan.size && !plan.size.endsWith('K')
/** What a stored balance or floor is shown from: 0, or the made-up start balance of a plan without a size. */
export const baseOf = (plan: Plan) => (noSize(plan) ? plan.cap : 0)
/** The entries of the round the account is in. Entries saved before rounds were noted are told apart by the round's first day. */
export const roundLog = (a: MyAccount) => a.log.filter((x) => (x.r != null ? x.r === a.round : a.first ? x.d >= a.first : a.round === 1))

/** Where a trailing floor is at least, in balance, once the account closed a day at this balance. null: the floor does not move, or no such round. */
export function leastFloor(plan: Plan, round: number, balance: number): number | null {
  const step = roundsOf(plan)[round - 1], max = step?.rules.max
  return !max || max.trailing === 'none' ? null : Math.min(Math.max(balance, plan.cap) - max.amount, max.lockCap ?? Infinity)
}

/** today: the day it is, only used to count the days of a round with limited time. Without it they are counted up to the latest trade. */
export function standing(a: MyAccount, plan: Plan, today?: string): Standing {
  const steps = roundsOf(plan), $ = cash(plan), cap = plan.cap, eps = cap * 1e-9, assumed: string[] = [], wrong: string[] = []
  // A balance or floor the way it is shown for this plan.
  const at = (v: number) => $(v - baseOf(plan)), fields: Standing['fields'] = {}
  const no = (field: Field, why: string) => { wrong.push(why); fields[field] ??= why }
  const known = Number.isInteger(a.round) && a.round >= 1 && a.round <= steps.length, k = known ? a.round - 1 : 0
  const step = steps[k], { amount, trailing, lockCap } = step.rules.max, start = -amount, lock = lockCap === null ? null : lockCap - cap
  if (!known) no('round', steps.length > 1 ? `This plan has rounds 1 to ${steps.length}.` : 'This plan has one round only.')
  if (!(a.balance > 0 && Number.isFinite(a.balance))) no('balance', noSize(plan) ? 'Type in the profit so far.' : 'Type in the balance.')
  if (!(Number.isInteger(a.days) && a.days >= 0)) no('days', 'The number of trading days has to be 0 or more.')
  if (a.best !== null && !(a.best >= 0 && Number.isFinite(a.best))) no('best', 'The best day has to be 0 or more.')
  if (a.floor !== null && !Number.isFinite(a.floor)) no('floor', 'The floor is not a number.')
  const profit = a.balance - cap, mine = roundLog(a)
  let floor = start
  if (a.floor !== null) {
    floor = a.floor - cap
    // The firm shows cents: a floor that close to a fixed level of the plan is that level.
    for (const level of [start, lock]) if (level !== null && Math.abs(floor - level) < 0.01) floor = level
    if (trailing === 'none') { if (floor !== start) no('floor', `The floor of this plan does not move: it is ${at(cap + start)}.`) }
    else if (floor < start) no('floor', `The floor cannot be under the starting floor of ${at(cap + start)}.`)
    else if (lock !== null && floor > lock) no('floor', `The floor of this plan stops at ${at(cap + lock)}, it cannot be higher.`)
    // A balance at or under the floor is no typing error to stop at: the account can be lost.
    else if (a.balance - a.floor > eps) {
      // A floor from before a new high would make the account look safer than it is.
      const least = leastFloor(plan, a.round, a.balance)! - cap
      if (floor < least - 0.005) { floor = least; assumed.push(`With this balance the floor is at least ${at(cap + least)}, so that is used instead of the ${at(a.floor)} typed in.`) }
    }
  } else if (trailing !== 'none') {
    const top = Math.max(0, profit, ...mine.map((x) => x.balance - cap)), most = lock ?? Infinity
    floor = Math.max(Math.min(top - amount, most), ...mine.flatMap((x) => (x.floor !== null && x.floor - cap <= most ? [x.floor - cap] : [])))
    if (floor !== lock && (a.days > 0 || top > 0)) assumed.push(`The floor is not typed in. It is taken as ${at(cap + floor)}, as if the highest balance so far was ${at(cap + top)}. That is the best case: a higher ${trailing === 'eod' ? 'end-of-day balance' : 'balance, open profit included,'} in between would have put the floor higher. The number your firm shows is safer.`)
  }
  let best = a.best ?? 0
  if (a.best === null && a.days > 0) {
    const ends = [...new Map(mine.map((x) => [x.d, x.balance]))].sort(([x], [y]) => x.localeCompare(y))
    const gains = ends.slice(1).flatMap(([d, b], i) => (pauseOf(ends[i][0], d).tradingDays === 1 ? [b - ends[i][1]] : []))
    best = Math.max(0, profit / a.days, ...gains)
    if (step.consistencyFraction !== null) assumed.push(`The best day is not typed in. It is taken as ${$(best)}, the least that fits the balance, the trading days and the balances kept here. A bigger day would raise the target.`)
  }
  if (a.days === 0 && Math.abs(profit) > 0.005 && profit > floor) assumed.push('The balance has moved but no trading day is counted, so minimum days count from 0.')
  if (!step.inactivity && a.keep !== '1' && plan.idle?.startsWith('No rule found')) assumed.push('No rule on not trading was found for this plan, so none is counted.')
  const time = timeOf(plan, k)
  let used = 0
  if (time && a.days > 0) {
    if (a.first) {
      const latest = a.last ?? a.first
      used = (Date.parse(today && today > latest ? today : nextDay(latest)) - Date.parse(a.first)) / DAY
      if (!today) assumed.push('The days of this round are counted up to the day after the latest trade.')
    } else assumed.push(`The date of the first trade is not typed in, so the ${time} days of this round are counted from now.`)
  }
  let over: Standing['over'] = null, next: number | undefined
  if (!wrong.length) {
    const share = step.consistencyFraction
    if (profit - floor <= eps) over = 'lost'
    else if (time && used >= time) { over = 'lost'; assumed.push(`The ${time} calendar days of this round are over.`) }
    else if (profit >= step.targetBalance - cap - eps && (share === null || best <= share * profit + eps) && a.days >= step.minTradingDays) {
      if (a.round === steps.length) over = 'passed'
      else { next = a.round + 1; no('round', `Every goal of round ${a.round} is met. Set the account to round ${a.round + 1}.`) }
    }
  }
  return { round: a.round, profit, floor, best, days: a.days, used, assumed, wrong, over, fields, next }
}

/** The last day with a trade that the rule on not trading still allows after one on `last`. Monday to Friday only. */
export function lastInTime(last: string, rule: NonNullable<Idle>) {
  let d = last
  while (pauseOf(last, add(d, 1))[rule.unit] <= rule.max) d = add(d, 1)
  while (weekend(d) && d > last) d = add(d, -1)
  return d
}
const cents = (v: number) => Math.round(v * 100) / 100

export function todayRules(a: MyAccount, st: Standing, plan: Plan, set: Settings, date: string): TodayRules {
  const none = { room: 0, daily: null, need: 0, left: 0, raised: false, most: null, now: null, minDaysLeft: 0, tradeBy: null, endsOn: null }
  if (st.wrong.length) return { ...none, notNow: st.wrong[0] }
  const step = roundsOf(plan, set.pay, set.fee)[st.round - 1], cap = plan.cap, eps = cap * 1e-9, $ = cash(plan)
  const { profit, best } = st, share = step.consistencyFraction, goal = step.targetBalance - cap
  const need = share ? Math.max(goal, best / share) : goal
  const firm = rulesOf(plan, set.pay, set.fee)?.daily, own = Number(a.stop)
  const limits: NonNullable<TodayRules['daily']>[] = []
  // A limit that only ends the account under the start stops the day above it.
  if (firm) limits.push({ amount: firm.amount, ends: firm.hard && !(firm.above && profit - firm.amount >= -eps), own: false })
  if (own > 0) limits.push({ amount: own, ends: false, own: true })
  const rule = a.keep === '1' || plan.kept ? null : step.inactivity, time = timeOf(plan, st.round - 1)
  const tradeBy = rule && a.last ? lastInTime(a.last, rule) : null, endsOn = time && a.first ? add(a.first, time - 1) : null
  const out = {
    room: cents(profit - st.floor), daily: limits.sort((x, y) => x.amount - y.amount)[0] ?? null,
    need: cents(need), left: cents(Math.max(0, need - profit)), raised: need > goal + eps,
    most: share ? cents(Math.max(share * goal, best)) : null, minDaysLeft: Math.max(0, step.minTradingDays - st.days), tradeBy, endsOn,
  }
  const no = (notNow: string) => ({ ...out, now: null, notNow })
  if (st.over) return no(st.over === 'lost' ? 'The account is lost.' : 'It is passed already.')
  if (endsOn && date > endsOn) return no('The time of this round is over.')
  if (tradeBy && date > tradeBy) return no('No trade in time: the firm may have closed the account.')
  if (a.last && a.last >= date) return no('Today already has a trade, so this counts again from the next day.')
  if (st.days + 1 < step.minTradingDays) return no(`At least ${step.minTradingDays} trading days are needed.`)
  const low = Math.max(goal - profit, share ? best / share - profit : -Infinity)
  if (low <= eps) return { ...out, now: 0, notNow: '' }
  // A day counts as the best day too, so a bigger day can also need a bigger profit.
  if (share && Math.max(best, low) > share * (profit + low) + eps) return no(`A day that big would be more than ${pc(share)} of the profit, so it cannot pass today.`)
  const now = Math.ceil(low * 100 - 1e-5) / 100, level = share && a.cut === '1' && !plan.inst && !plan.instant ? cents(share * goal) : null
  if (level !== null && now > level) return no(`Cut winners stops the day at ${$(level)}, less than passing today needs.`)
  return { ...out, now, notNow: '' }
}

/** Every real trading day as the next day of this account: how it went from there. days: loaded as the account is traded. plan: as planFor gives it. */
export function fromHere(days: Day[], plan: Plan, st: Standing): FromHere {
  if (st.over || st.wrong.length || !days.length) {
    const pass = st.over === 'passed' ? 1 : 0
    return { starts: [], pass, fail: st.over === 'lost' ? 1 : 0, open: 0, days: NaN, calendar: NaN, n: 0, flip: pass }
  }
  const starts = everyStart(days, plan, st)
  return { starts, ...summary(starts), flip: summary(coinFlip(days, plan, 2000, st)).pass }
}

/** The latest day up to `today` that markets open on. Holidays are not known here. */
export const tradingDay = (today: string) => { let d = today; while (weekend(d)) d = add(d, -1); return d }
const before = (a: MyAccount): Before => ({ balance: a.balance, floor: a.floor, best: a.best, days: a.days, first: a.first, last: a.last, seen: a.seen ?? null })
const latest = (a: MyAccount) => [a.seen, a.last, ...roundLog(a).map((x) => x.d)].reduce<string>((x, d) => (d && d > x ? d : x), '')
/** Has a balance for the latest trading day been typed in? */
export const upToDate = (a: MyAccount, today: string) => latest(a) >= tradingDay(today)

/** Why a balance cannot be saved for this day, '' when it can. */
export function dayError(a: MyAccount, d: string, today: string): string {
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || d < '2000-01-01') return 'Choose the day'
  if (d > today) return 'A day after today'
  if (weekend(d)) return 'Markets are closed on a weekend'
  return d < latest(a) ? `Before the latest entry, ${day(latest(a))}. To change that one, undo it first.` : ''
}

/** What a new balance for day `d` suggests. A day typed again starts from where that day started. traded null: a changed balance means a trade. */
export function suggest(a: MyAccount, plan: Plan, d: string, balance: number | null, traded: boolean | null) {
  const again = roundLog(a).find((x) => x.d === d), was = again?.was ?? before(a)
  const change = balance === null ? 0 : cents(balance - was.balance), trade = traded ?? change !== 0
  // A floor that was typed in follows a new high; an empty one stays empty.
  const least = balance === null || was.floor === null ? null : leastFloor(plan, a.round, balance)
  const previous = was.seen ?? was.last
  return {
    was, again: !!again, change, traded: trade,
    days: trade ? was.days + 1 : was.days,
    best: was.best !== null && trade && change > was.best ? change : was.best,
    floor: was.floor !== null && least !== null && least > was.floor + 0.005 ? cents(least) : was.floor,
    /** Trading days from the entry before to this one, when more than one. */
    skipped: previous && d > previous ? Math.max(0, pauseOf(previous, d).tradingDays - 1) : 0,
  }
}

export type Update = { d: string; balance: number; floor: number | null; best: number | null; days: number; traded: boolean }
/** The account with this day typed in. */
export function saveDay(a: MyAccount, u: Update): MyAccount {
  const was = roundLog(a).find((x) => x.d === u.d)?.was ?? before(a), last = u.traded ? u.d : was.last
  return {
    ...a, balance: u.balance, floor: u.floor, best: u.best, days: u.days, seen: u.d, last, first: u.days === 0 ? null : was.days === 0 ? last : was.first,
    log: [...a.log.filter((x) => !(x.d === u.d && roundLog(a).includes(x))), { d: u.d, balance: u.balance, floor: u.floor, r: a.round, was }].sort((x, y) => x.d.localeCompare(y.d)),
  }
}

/** The account before its latest entry, null: that entry cannot be undone. */
export function undo(a: MyAccount): MyAccount | null {
  const entry = roundLog(a).at(-1)
  return entry?.was ? { ...a, ...entry.was, log: a.log.filter((x) => x !== entry) } : null
}

/** A round starts at the first balance again. What was typed in before stays, under its own round. */
export const newRound = (a: MyAccount, plan: Plan, round: number): MyAccount => ({
  ...a, round, balance: plan.cap, floor: null, best: 0, days: 0, first: null, last: null, seen: null,
  log: a.log.map((x) => (x.r != null ? x : { ...x, r: a.round })),
})

/** Only the round in progress: a run that passed it ends there. */
export const thisRound = (starts: Start[]): Start[] => starts.map((s) => {
  const end = s.rounds?.[0]
  return end === undefined || end >= s.days ? s : { ...s, path: s.path.slice(0, end + 1), floor: s.floor.slice(0, end + 1), days: end, end: 'pass', why: undefined }
})

const quantile = (v: number[], q: number) => { const i = (v.length - 1) * q, k = Math.floor(i); return v[k] + (v[Math.min(k + 1, v.length - 1)] - v[k]) * (i - k) }
/**
 * Where the runs stand after 0, 1, 2 ... trading days: the middle one, and the range with 8 of 10 of them.
 * A passed or failed run stays where it ended, a passed one at the target. A run the data ran out on is counted only as far as it goes.
 */
export function bands(starts: Start[], ahead: number, target: number | null): { low: number; mid: number; high: number }[] {
  const out: { low: number; mid: number; high: number }[] = []
  for (let d = 0; d <= ahead; d++) {
    const v: number[] = []
    for (const s of starts) {
      const end = s.path.length - 1
      if (d > end && s.end === 'open') continue
      // An account that starts above the target (days still missing) stays at least where it is.
      v.push(d >= end && s.end === 'pass' && target !== null ? Math.max(target, s.path[0]) : s.path[Math.min(d, end)])
    }
    if (!v.length) break
    v.sort((x, y) => x - y)
    out.push({ low: quantile(v, 0.1), mid: quantile(v, 0.5), high: quantile(v, 0.9) })
  }
  return out
}
