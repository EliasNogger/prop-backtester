// What a plan's rules are, read from its rule set (ruleSet in prop.ts), so the pages never have to know a firm.
import { pc, usd, type Plan, type Settings, type StrategyInfo } from './app'
import { ruleSet, rulesOf, type Start } from './prop'
import { ChallengeSpecSchema } from './propsim/spec/challenge'

/** Dollars, with cents where the plan is so small that they matter. */
export const cash = (plan: Plan) => (v: number | null | undefined, sign = false) =>
  v != null && Number.isFinite(v) && plan.k < 0.1 && Math.abs(v) < 100 && Math.round(v * 100) % 100 ? `${v < 0 ? '−' : sign ? '+' : ''}$${Math.abs(v).toFixed(2)}` : usd(v, sign)

export function termsOf(plan: Plan, set: Settings, info: StrategyInfo) {
  const spec = ChallengeSpecSchema.parse(ruleSet(plan, set.pay, set.fee)), $ = cash(plan)
  const cents = (v: number) => Math.round(v * 100) / 100, dollars = (r: { amount?: number; pct?: number }) => cents(r.amount ?? (r.pct! / 100) * spec.accountSize)
  const rounds = spec.steps.map((s) => ({ goal: cents(s.profitTargetAmount ?? (s.profitTargetPct! / 100) * spec.accountSize), minDays: s.minTradingDays, share: s.consistency ? s.consistency.maxBestDayProfitPct / 100 : null }))
  const { maxLoss: m, dailyLoss: d, fees: f, funded } = spec, loss = dollars(m), first = rounds[0], same = rounds.every((r) => r.goal === first.goal), p = funded.payoutRules
  const own = rulesOf(plan, set.pay, set.fee), of = own?.funded, instant = !!(plan.inst || plan.instant), soft = own?.daily && !own.daily.hard ? own.daily.amount : null, once = own?.steps[0]?.max, idle = own?.idle
  const upTo = m.lockOffsetAmount ? `, up to ${$(m.lockOffsetAmount)} above the start` : ', up to the start'
  const floor = m.mode === 'static-initial' ? `floor ${$(loss)} below the start, it never moves`
    : m.mode === 'trailing-realized-eod' ? `floor ${$(loss)} under the best end-of-day balance${m.locksAtInitial ? upTo : ''}`
      : `floor ${$(loss)} under the highest balance during the day, open profit included${m.mode === 'trailing-locks-at-initial' ? upTo : ''}`
  const rules = [
    instant && own?.price == null && own ? 'funded at once' : plan.inst ? `${$(f.price)} back after ${$(first.goal)} of profit` : instant ? `funded at once for ${$(f.price)}, covered by ${$(first.goal)} of profit` : rounds.length > 1 ? `${rounds.length} rounds, target ${same ? `${$(first.goal)} each` : rounds.map((r) => $(r.goal)).join(', then ')}` : `target ${$(first.goal)}`,
    floor,
    d && own?.daily?.above ? `daily loss limit ${$(dollars(d))}, reaching it stops the day, or ends the account if that leaves it below the start` : d ? `daily loss limit ${$(dollars(d))}, reaching it ends the account` : soft ? `daily loss limit ${$(soft)}, reaching it stops the day` : '',
    once && !instant ? `${once} days of time${rounds.length > 1 ? ' a round' : ''}` : '',
    first.share ? `best day at most ${pc(first.share)} of the profit` : '',
    first.minDays > 1 ? `at least ${first.minDays} trading days${rounds.length > 1 ? ' a round' : ''}` : '',
    idle ? `closed after ${idle.unit === 'weeks' ? 'a calendar week' : idle.unit === 'months' ? 'a whole calendar month' : `more than ${idle.max} ${idle.unit === 'days' ? 'days' : 'trading days'}`} without a trade` : plan.kept ? 'kept open in quiet weeks with one tiny trade' : '',
    plan.lev ? `leverage ${plan.lev}x${plan.wlev ? `, ${plan.wlev}x over a weekend` : ''}` : [plan.nq ? `${plan.nq} ${info.inst.code}` : '', plan.mnq && info.inst.micro ? `${plan.mnq} ${info.inst.micro}` : ''].filter(Boolean).join(' or ').replace(/^/, 'up to '),
    plan.flat ? `flat by ${plan.flat} New York` : 'overnight allowed',
  ].filter(Boolean)
  const cash_ = (a: number[]) => (new Set(a).size > 1 ? `${$(a[0])}, later ${$(a.at(-1))}` : $(a[0]))
  const payout = own?.fixed ? [`one payout of ${$(own.fixed)} after the last round, then the account is over`] : of ? [
    of.days ? `${of.days} ${of.dayMin ? `days of ${$(of.dayMin)} or more` : 'trading days'} before a payout` : of.wait ? `a payout every ${of.wait === 1 ? 'day' : `${of.wait} days`}` : 'a payout on any day',
    of.first === 1 ? `new profit since the last payout, at least ${$(of.min)} each` : of.first ? `${$(of.first)} of new profit${of.later && of.later !== of.first ? `, later ${$(of.later)}` : ''}` : of.later ? `${$(of.later)} of new profit after the first` : '',
    of.cons ? `best day at most ${[...new Set(of.cons)].map((v) => pc(v)).join(', then ')} of the profit` : '',
    of.share < 1 ? `at most ${pc(of.share)} of the profit at a time` : '', of.cap ? `up to ${cash_(of.cap)}` : '',
    of.buffer ? `${$(of.buffer)} has to stay in` : '', of.floor !== null ? `then the floor is fixed at ${of.floor ? `${$(of.floor)} above the start` : 'the start'}` : '',
    of.most ? `over after ${of.most} payouts` : of.total ? `over after ${$(of.total)} paid out` : of.endGross ? `over at ${$(of.endGross)} of profit` : '',
    `you keep ${of.tiers ? of.tiers.map(([v, q]) => (v ? `${pc(q)} up to ${$(v)}` : `${pc(q)} above`)).join(' and ') : pc(of.split)}${of.fee ? `, less $${of.fee} a payout` : ''}`,
  ].filter(Boolean) : [
    p?.minWinningDays ? `${p.minWinningDays} ${p.winningDayMinProfit ? `days of ${$(p.winningDayMinProfit)} or more` : 'winning days'} before a payout` : 'a payout on any day',
    p?.consistencyMaxBestDayPct ? `best day at most ${p.consistencyMaxBestDayPct}% of the profit` : '',
    p?.maxPayoutPctOfProfit && p.maxPayoutPctOfProfit < 100 ? `at most ${p.maxPayoutPctOfProfit}% of the profit at a time` : '',
    p?.maxPayoutAmount ? `up to ${$(p.maxPayoutAmount)}` : '',
    p?.bufferAmount ? `${$(p.bufferAmount)} has to stay in` : '',
    `you keep ${funded.profitSplitPct}%${plan.inst ? '' : ', less $30 a payout'}`,
  ].filter(Boolean)
  return {
    rounds, loss, rules, payout, instant, fixedFloor: m.mode === 'static-initial', byDay: m.mode === 'static-initial' || m.mode === 'trailing-realized-eod', daily: d ? dollars(d) : soft,
    // Vest pays out any day, so its price really is earned back. The other firms' instant accounts have payout rules first: there it is only profit on paper.
    good: plan.inst ? 'earned back' : instant ? 'covered the price' : 'passed', Good: plan.inst ? 'Earned back' : instant ? 'Covered the price' : 'Passed',
    chance: plan.inst ? 'Chance to earn the price back' : instant ? 'Chance that profit covers the price, with nothing taken out' : 'Chance to pass',
  }
}
export type Terms = ReturnType<typeof termsOf>

/** Share of accounts that had reached the target at the end of a day but had to go on, because one day was too big a part of the profit. */
export function slowed(starts: Start[], { goal, share }: Terms['rounds'][number]) {
  if (!share) return null
  return starts.filter((s) => {
    let best = 0
    // Only the day a loss limit was hit has no normal close; an account that ran out of time or trades had one.
    const closes = s.why === 'floor' || s.why === 'daily' ? s.path.length - 1 : s.path.length
    for (let i = 1; i < closes; i++) {
      best = Math.max(best, s.path[i] - s.path[i - 1])
      if (s.path[i] >= goal && s.path[i] < best / share - 1e-6) return true
    }
    return false
  }).length / starts.length
}
