// A typed-in account against the simulator: a fresh one is every start day, one taken over halfway ends as it did, and today's amount is where it passes.
import { expect, it } from 'vitest'
import type { Plan, Settings, StrategyInfo } from './app'
import { amount, balanceMoney, defaultPeriod } from './components/my-data'
import { bands, baseOf, dayError, fromHere, newRound, noSize, roundLog, saveDay, standing, suggest, thisRound, todayRules, undo, upToDate, type MyAccount, type Standing } from './my-account'
import { page } from './plan-checks'
import plans from './plans.test.json'
import { coinFlip, everyStart, ruleSet, withPauses, type Day, type Start, type Trade } from './prop'
import { resolveSteps, simulateStep } from './propsim/engine/attempt'
import { Rng } from './propsim/engine/rng'
import type { TradeSource } from './propsim/engine/trades'
import { ChallengeSpecSchema } from './propsim/spec/challenge'

const load = (id: string, sz: string) =>
  withPauses(page(id, true, true)<[string, Trade[]][]>(`daysOf({slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'${sz}',stop:'0',path:'s',fee:'s'}).map(([d,x])=>[d,x.map(t=>[t.p,Math.min(t.m,t.p,0),Math.max(0,t.p,(t.t.mfe??0)*t.q*UP),bestOpen(t)])])`).map(([d, t]) => ({ d, t })))
const STRATEGIES: [string, string][] = [['placeholder-a', '3'], ['placeholder-b', '6'], ['placeholder-c', 'N1']]
const all = plans as unknown as Plan[]
const APP = page('placeholder-a')<Plan[]>('FIRMS')
const PLANS = [APP[0], ...['vest50000', 'vest500'].map((id) => APP.find((p) => p.id === id)!),
  ...['topstep-static-50k', 'topstep-best-50k', 'topstep-combine-50k-dll', 'lucid-daily-50k-intraday-intraday-dll', 'lucid-pro-50k-dll', 'ftmo-futures-pro-50k', 'tpt-eod-50k', 'topstep-challenge-1500', 'lucid-direct-50k', 'alpha-zero-50k', 'tradeday-quick-pay-intraday-25k'].map((id) => all.find((p) => p.id === id)!)]
/** Small accounts get the trades at their own scale, cut: with the best open result that "Cut winners" needs. */
const sized = (days: Day[], plan: Plan, cut: boolean): Day[] => {
  const k = plan.inst ? plan.k : 1
  return days.map((x) => ({ ...x, t: x.t.map(([p, m, h = 0, b]): Trade => (cut && b != null ? [p * k, m * k, h * k, b * k] : [p * k, m * k, h * k])) }))
}
const DAYS = STRATEGIES.map(([id, sz]) => load(id, sz))
const account = (plan: Plan, more: Partial<MyAccount> = {}): MyAccount => ({ id: 'x', name: 'x', plan: plan.id, s: 'x', sz: '1', stop: '0', cut: '0', keep: '0', round: 1, balance: plan.cap, floor: null, best: 0, days: 0, first: null, last: null, log: [], ...more })
const stepsOf = (plan: Plan) => resolveSteps(ChallengeSpecSchema.parse(ruleSet(plan, 's', 's')))

it('a fresh account is every start day, exactly', () => {
  const seen = new Set<string>()
  for (const plan of PLANS) for (const [s, raw] of DAYS.entries()) for (const cut of [false, true]) {
    const days = sized(raw, plan, cut), st = standing(account(plan), plan)
    expect([st.wrong, st.over, st.assumed.filter((x) => !x.startsWith('No rule'))]).toEqual([[], null, []])
    const want = everyStart(days, plan)
    want.forEach((x) => seen.add(x.why ?? x.end))
    if (s || cut) expect(everyStart(days, plan, st)).toStrictEqual(want)
    else {
      const got = fromHere(days, plan, st)
      expect(got.starts).toStrictEqual(want)
      expect(coinFlip(days, plan, 2000, st)).toStrictEqual(coinFlip(days, plan))
      expect(got.n).toBe(days.length)
    }
  }
  expect([...seen].sort()).toEqual(['daily', 'floor', 'idle', 'open', 'pass', 'time'])
}, 120000)

/** The account of a simulated start after k of its days, as a person would type it in. */
function after(days: Day[], plan: Plan, a: Start, i0: number, k: number) {
  const done = a.rounds?.filter((x) => x <= k) ?? [], from = done.at(-1) ?? 0, n = k - from
  const best = Math.max(0, ...a.path.slice(from + 1, k + 1).map((v, i) => v - (i ? a.path[from + i] : 0)))
  return account(plan, { round: done.length + 1, days: n, ...(n ? { balance: plan.cap + a.path[k], floor: plan.cap + a.floor[k], best, first: days[i0 + from].d, last: days[i0 + k - 1].d } : {}) })
}

it('an account taken over after k days goes on exactly as it did', () => {
  const rng = new Rng(3), wrong: string[] = [], seen = { n: 0, later: 0, boundary: 0, locked: 0, met: 0, time: 0 }
  for (const [p, plan] of PLANS.entries()) for (const [s, raw] of DAYS.entries()) {
    const days = sized(raw, plan, (p + s) % 2 === 0), starts = everyStart(days, plan), steps = stepsOf(plan)
    for (let tries = 0, done = 0; done < 25 && tries < 500; tries++) {
      const i0 = Math.floor(rng.next() * days.length), a = starts[i0]
      if (a.days < 2) continue
      const k = 1 + Math.floor(rng.next() * (a.days - 1)), today = days[i0 + k].d, acc = after(days, plan, a, i0, k), st = standing(acc, plan, today)
      const name = `${plan.id} ${STRATEGIES[s][0]} ${a.d0} after ${k}`
      done++; seen.n++
      if (st.wrong.length || st.over) { wrong.push(`${name}: ${st.over} ${st.wrong}`); continue }
      const b = everyStart(days.slice(i0 + k, a.end === 'open' ? undefined : i0 + a.days + 2), plan, st)[0]
      const same = (x: number[], y: number[]) => x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 1e-6)
      if (b.end !== a.end || b.why !== a.why || k + b.days !== a.days || b.d1 !== a.d1 || !same(b.path.slice(acc.days ? 0 : 1), a.path.slice(acc.days ? k : k + 1)) || !same(b.floor.slice(acc.days ? 0 : 1), a.floor.slice(acc.days ? k : k + 1))) wrong.push(`${name}: ${b.end} ${b.why} ${k + b.days} against ${a.end} ${a.why} ${a.days}`)
      const step = steps[st.round - 1], lock = step.rules.max.lockCap
      if (st.round > 1) seen.later++
      if (acc.days === 0) seen.boundary++
      if (lock !== null && plan.cap + st.floor >= lock - 1e-6) seen.locked++
      if (st.profit >= step.targetBalance - plan.cap) seen.met++
      if (st.used) seen.time++
    }
  }
  expect(wrong.slice(0, 6)).toEqual([])
  expect(seen.n).toBeGreaterThan(800)
  for (const v of Object.values(seen)) expect(v).toBeGreaterThan(0)
}, 120000)

/** Whether one more day that makes x passes the round, by the simulator's own rules. */
function passes(plan: Plan, st: Standing, x: number) {
  const source: TradeSource = { wholeDay: true, reset: () => {}, nextDayTradeCount: () => 1, nextTradeR: () => x, lastTradeLow: () => Math.min(x, 0) }
  return simulateStep(stepsOf(plan)[st.round - 1], source, { mode: 'fixed-amount', value: 1 }, new Rng(1), plan.cap, 1, { peak: plan.cap, maxDrawdown: 0 }, undefined, { balance: plan.cap + st.profit, floor: plan.cap + st.floor, best: st.best, tradingDays: st.days }).passed
}
const SET = { pay: 's', fee: 's' } as Settings

it("today's amount is where the account passes, and not a cent or two below", () => {
  const rng = new Rng(5), wrong: string[] = [], seen = { number: 0, zero: 0, share: 0, young: 0 }
  for (const plan of PLANS) {
    const steps = stepsOf(plan), cents = (v: number) => Math.round(v * 100) / 100
    for (let i = 0; i < 300; i++) {
      const round = 1 + Math.floor(rng.next() * steps.length), step = steps[round - 1], goal = step.targetBalance - plan.cap, loss = step.rules.max.amount
      const balance = cents(plan.cap + rng.next() * (goal * 1.3 + loss / 2) - loss / 2), best = cents(rng.next() < 0.3 ? 0 : rng.next() * goal * 0.9), days = Math.floor(rng.next() * (step.minTradingDays + 2))
      const a = account(plan, { round, balance, best, days }), st = standing(a, plan)
      if (st.wrong.length || st.over) continue
      const t = todayRules(a, st, plan, SET, '2026-01-05'), name = `${plan.id} round ${round} ${balance} best ${best} days ${days}: ${t.now} ${t.notNow}`
      if (t.now !== null) {
        seen[t.now ? 'number' : 'zero']++
        if (!passes(plan, st, t.now)) wrong.push(`${name} does not pass`)
        if (t.now > 0 && passes(plan, st, t.now - 0.011)) wrong.push(`${name} passes below`)
      } else {
        seen[st.days + 1 < step.minTradingDays ? 'young' : 'share']++
        const top = goal * 4
        for (let x = 0; x <= top; x += top / 800) if (passes(plan, st, x)) { wrong.push(`${name} but ${x} passes`); break }
      }
    }
  }
  expect(wrong.slice(0, 6)).toEqual([])
  for (const v of Object.values(seen)) expect(v).toBeGreaterThan(0)
}, 120000)

it('the edges: floors, lost, passed, daily limits and dates', () => {
  const plan = APP[0], at = (more: Partial<MyAccount>) => standing(account(plan, more), plan)
  expect([at({ balance: 48000 }).over, at({ balance: 49000, floor: 49000 }).over, at({ balance: 53000, best: 1500, days: 2 }).over, at({ balance: 53000, best: 2000, days: 2 }).over]).toEqual(['lost', 'lost', 'passed', null])
  for (const floor of [47000, 50100]) expect(Object.keys(at({ balance: 49500, floor }).fields!)).toEqual(['floor'])
  // A balance under the floor is no typing error: the account is lost, and that can be saved.
  expect([at({ balance: 49500, floor: 50000 }).over, at({ balance: 49500, floor: 50000 }).wrong]).toEqual(['lost', []])
  expect(at({ round: 2 }).wrong.length).toBe(1)
  // The floor from the highest balance kept here, and the best day from one trading day to the next (Friday to Monday).
  const st = at({ balance: 50500, best: null, days: 3, first: '2026-01-01', last: '2026-01-05', log: [{ d: '2026-01-02', balance: 51000, floor: null }, { d: '2026-01-05', balance: 51400, floor: null }, { d: '2026-01-07', balance: 50500, floor: null }] })
  expect([st.floor, st.best]).toEqual([-600, 400])
  expect(st.assumed.length).toBeGreaterThanOrEqual(2)
  const t = todayRules(account(plan, { stop: '750' }), at({ balance: 51000, floor: 49000, best: 2000, days: 1 }), plan, SET, '2026-01-05')
  expect([t.room, t.daily, t.need, t.left, t.raised, t.most, t.now]).toEqual([2000, { amount: 750, ends: false, own: true }, 3636.36, 2636.36, true, 2000, null])
  const two = stepsOf(all.find((p) => p.id === 'topstep-challenge-1500')!)
  expect(two.length).toBeGreaterThan(1)
  const dated = (id: string, last: string, more: Partial<MyAccount> = {}) => {
    const p = all.find((x) => x.id === id)!, a = account(p, { days: 1, first: '2026-01-05', last, ...more })
    return todayRules(a, standing(a, p, '2026-01-09'), p, SET, '2026-01-09')
  }
  // 7 calendar days after Friday the 9th is Friday the 16th; 10 trading days after it is Friday the 23rd; 30 days after it is a Sunday.
  expect([dated('mffu-pro-50k', '2026-01-09').tradeBy, dated('alpha-zero-50k', '2026-01-09').tradeBy, dated('lucid-pro-50k-dll', '2026-01-09').tradeBy, dated('mffu-pro-50k', '2026-01-09', { keep: '1' }).tradeBy]).toEqual(['2026-01-16', '2026-01-23', '2026-02-06', null])
  const limited = all.find((p) => p.id === 'topstep-static-50k')!, max = Object.values(limited.rules!)[0].steps[0].max!
  expect(dated(limited.id, '2026-01-08').endsOn).toBe(new Date(Date.parse('2026-01-05') + (max - 1) * 864e5).toISOString().slice(0, 10))
  expect(standing(account(limited, { days: 1, first: '2026-01-05', last: '2026-01-05' }), limited, '2027-01-05').over).toBe('lost')
  const hard = all.find((p) => p.id === 'tpt-eod-50k')!, limit = Object.values(hard.rules!)[0].daily!.amount
  const daily = (balance: number) => todayRules(account(hard), standing(account(hard, { balance, days: 1 }), hard), hard, SET, '2026-01-05').daily
  expect([daily(hard.cap + limit + 10)!.ends, daily(hard.cap + 10)!.ends]).toEqual([false, true])
})

it('a floor typed in before a new high follows the balance, and stops at the lock', () => {
  const ts50 = APP[0]
  const a: MyAccount = { id: '', name: '', plan: 'ts50', s: '', sz: '3', stop: '0', cut: '0', keep: '0', round: 1, balance: 51500, floor: 48200, best: 900, days: 4, first: null, last: null, log: [] }
  const old = standing(a, ts50)
  expect(old.floor).toBe(-500)
  expect(old.assumed.join()).toContain('at least $49,500')
  expect(standing({ ...a, balance: 52900 }, ts50).floor).toBe(0)
  expect(standing({ ...a, floor: 49800 }, ts50)).toMatchObject({ floor: -200, assumed: [] })
  expect(standing({ ...a, balance: 48100 }, ts50).over).toBe('lost')
})

it('typed amounts', () => {
  expect(['51,200', '51 200', '$51200.50', ' 51\u00a0200.5 ', '0'].map((t) => amount(t))).toEqual([51200, 51200, 51200.5, 51200.5, 0])
  expect(['51.200', '51,20', '1 00', '-5', '', 'abc', '1.000,50', '5.555'].map((t) => amount(t))).toEqual([null, null, null, null, null, null, null, null])
  expect([amount('-300', true), amount('$-1,000', true), amount('\u2212 20.5', true), amount('-0', true)]).toEqual([-300, -1000, -20.5, 0])
})

it('a plan without an account size shows profit, not the made-up balance', () => {
  const without = all.filter(noSize)
  expect(without.map((p) => p.id)).toEqual(['topstep-challenge-100', 'topstep-challenge-500', 'topstep-challenge-1500', 'topstep-challenge-3000', 'topstep-challenge-6000', 'topstep-challenge-9000'])
  const plan = without[3], $ = balanceMoney(plan)
  expect([baseOf(plan), $(plan.cap + 3000), $(plan.cap)]).toEqual([plan.cap, '$3,000', '$0'])
  expect(standing(account(plan, { balance: plan.cap + 0 }), plan).over).toBe(null)
  expect(standing(account(plan, { floor: plan.cap + 500 }), plan).wrong.join()).not.toContain('50,')
})

const P = () => APP[0]
const typed = (a: MyAccount, d: string, balance: number) => {
  const s = suggest(a, P(), d, balance, null)
  return saveDay(a, { d, balance, floor: s.floor, best: s.best, days: s.days, traded: s.traded })
}

it('the daily update: the same day twice, an earlier day, a day skipped, undo', () => {
  const start = account(P()), one = typed(start, '2026-01-05', 52000), again = typed(one, '2026-01-05', 51000)
  expect([one.days, one.best, one.first, one.last]).toEqual([1, 2000, '2026-01-05', '2026-01-05'])
  // A correction of the same day starts from before that day: the wrong 2,000 is gone.
  expect([again.days, again.best, again.balance, again.log.length]).toEqual([1, 1000, 51000, 1])
  const two = typed(again, '2026-01-06', 51400)
  expect([two.days, two.best, two.log.length, suggest(again, P(), '2026-01-09', 51400, null).skipped, suggest(again, P(), '2026-01-06', 51400, null).skipped]).toEqual([2, 1000, 2, 3, 0])
  // No new balance, no trade: the day is kept, the days and the latest trade are not moved.
  const quiet = typed(two, '2026-01-07', 51400)
  expect([quiet.days, quiet.last, quiet.seen, upToDate(quiet, '2026-01-07'), upToDate(quiet, '2026-01-08'), upToDate(two, '2026-01-06')]).toEqual([2, '2026-01-06', '2026-01-07', true, false, true])
  expect(dayError(quiet, '2026-01-06', '2026-01-09')).toContain('Before the latest entry')
  expect([dayError(quiet, '2026-01-07', '2026-01-09'), dayError(quiet, '2026-01-12', '2026-01-09'), dayError(quiet, '2026-01-10', '2026-01-12'), dayError(quiet, '', '2026-01-09')]).toEqual(['', 'A day after today', 'Markets are closed on a weekend', 'Choose the day'])
  // Saturday and Sunday count as up to date after Friday.
  expect(upToDate(typed(start, '2026-01-09', 50100), '2026-01-11')).toBe(true)
  const { log, ...back } = undo(undo(quiet)!)!
  const { log: kept, ...same } = again
  expect([back, log]).toEqual([same, kept])
  expect(undo(start)).toBe(null)
})

it('a new round draws from its own start, also for accounts saved before rounds were noted', () => {
  const plan = all.find((p) => p.id === 'topstep-challenge-1500')!
  const old = account(plan, { days: 1, balance: plan.cap + 3100, first: '2026-01-05', last: '2026-01-05', log: [{ d: '2026-01-05', balance: plan.cap + 3100, floor: null }] })
  const next = newRound(old, plan, 2)
  expect([next.round, next.balance, next.days, next.floor, roundLog(next).length, next.log.length, roundLog(old).length]).toEqual([2, plan.cap, 0, null, 0, 1, 1])
  const day = saveDay(next, { d: '2026-01-05', balance: plan.cap + 200, floor: null, best: 200, days: 1, traded: true })
  // Both rounds have an entry for that day: neither replaces the other.
  expect([day.log.length, roundLog(day).map((x) => x.balance)]).toEqual([2, [plan.cap + 200]])
  // Untagged entries of a later round are told by its first day.
  const later = { ...old, round: 2, first: '2026-01-07', log: [...old.log, { d: '2026-01-07', balance: plan.cap + 100, floor: null }] }
  expect(roundLog(later).map((x) => x.d)).toEqual(['2026-01-07'])
  const st = standing(account(plan, { balance: plan.cap + 100000, days: 30, best: 100 }), plan)
  expect([st.next, Object.keys(st.fields!)]).toEqual([2, ['round']])
})

it('the band: ended runs stay where they ended, unfinished ones stop counting', () => {
  const run = (end: Start['end'], path: number[], rounds?: number[]): Start => ({ d0: '', d1: '', end, path, floor: path, days: path.length - 1, rounds })
  const starts = [run('pass', [0, 500, 1200]), run('fail', [0, -1000]), run('open', [0, 100, 200, 300])]
  const b = bands(starts, 3, 1000)
  // Day 2: passed at the target (not 1,200), failed still at -1,000, the open one at 200.
  expect([b[2].low, b[2].mid, b[2].high]).toEqual([-760, 200, 840])
  expect([b[3].low, b[3].mid, b[3].high]).toEqual([-740, 300, 860])
  // The open run is gone after its data: it is not held at 300.
  expect(bands(starts, 5, 1000)[5]).toEqual({ low: -800, mid: 0, high: 800 })
  expect(bands([run('open', [0, 1])], 4, null)).toHaveLength(2)
  expect(thisRound([run('fail', [0, 900, 0, -500], [1])])[0]).toMatchObject({ end: 'pass', days: 1, path: [0, 900] })
})

it('the years of the page are the newest long stretch on real prices, not the sidebar\'s', () => {
  const p = (id: string, from: string, to: string, name = id) => ({ id, name, from, to })
  const info = (periods: object[]) => ({ periods, start: 'B' }) as unknown as StrategyInfo
  expect(defaultPeriod(info([p('B', '2020-01-01', '2021-12-31'), p('A', '2010-01-01', '2019-12-31'), p('O', '2022-01-01', '2026-08-06'), p('P', '2023-01-01', '2026-08-06'), p('Y', '2026-01-01', '2026-12-22', 'partly estimated'), { id: 'T', name: 'all', all: true }])).id).toBe('P')
  expect(defaultPeriod(info([p('Y', '2026-01-01', '2026-12-22')])).id).toBe('Y')
})
