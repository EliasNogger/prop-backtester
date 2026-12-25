// One account in the "several accounts" calculation is the Payouts page; copies of it lose everything together.
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { against, group, openLine, quantile, type AccountsJob, type Line } from './accounts-core'
import type { Plan } from './app'
import { marketDays } from './compare-core'
import { filesOf, openCalc, type Files } from './finder-core'
import plans from './plans.test.json'

const D = '../../design/', all = plans as unknown as Plan[], market = marketDays(readFileSync(D + 'markets/nq.js', 'utf8'))
const load = (s: string) => { const f: Files = {}; for (const x of [...filesOf(s), `strategies/${s}/stops.js`]) if (existsSync(D + x)) f[x] = readFileSync(D + x, 'utf8'); f['ways.json'] = readFileSync(`../cache/ways/${s}.json`, 'utf8'); return f }
const files = { a: load('placeholder-b'), b: load('placeholder-a') }
const top = { id: 'ts50', firm: 'Topstep', name: 'Topstep 50K', cap: 50000, nq: 5, mnq: 50, flat: '16:10', goal: 3000, loss: 2000, trail: 1, cons: 0.55, k: 1 } as Plan
const vest = { id: 'vest5000', firm: 'Vest Instant', name: 'Vest', on: 'a', inst: 1, cap: 5000, nq: 0, mnq: 5, flat: null, goal: 200 / 0.95, loss: 200, fee: 200, split: 0.95, lev: 50, wlev: 5, taker: 0.000025, k: 0.1 } as unknown as Plan
const job: AccountsJob = { slip: '0', stop: '0', keep: '0', deal: '0', news: '0', cut: '0', pay: 's', fee: 's', from: '2023-01-01', to: '2026-08-06' }
it.each([['ts50', '3'], ['lucid-flex-50k-no-dll-c50', '3'], ['tpt-eod-25k', '2'], ['mffu-rapid-50k', '3'], ['lucid-direct-50k', '2'], ['vest5000', '0.3']])('one account equals the Payouts page: %s', (id, sz) => {
  const plan = id === 'ts50' ? top : id === 'vest5000' ? vest : all.find((p) => p.id === id)!, x = openLine(files.a, market, plan, 'placeholder-b', job), l = x.line(sz)!, one = group([l], 0)!
  const ask = openCalc(files.a, 'placeholder-b', plan, { ...job, s: 'placeholder-b', per: ['x'] })
  ask(`var i0=inPer;inPer=d=>d>='${job.from}'&&d<='${job.to}'`)
  const s = `{per:'x',sz:'${sz}',slip:'0',stop:'0',rk:'0',fz:'same',path:'s',fee:'s',when:'${plan.inst ? '1' : 'a'}'}`, e = ask(`(e=>({n:e.Y.length,mid:e.mid,lo:e.lo,hi:e.hi,lost:e.lost,none:e.none,low:e.Y.map(y=>-y.low),evals:e.Y.map(y=>y.evals)}))(econ(${s}))`) as { n: number; mid: number; lo: number; hi: number; lost: number; none: number; low: number[] }
  expect(one.n).toBe(e.n)
  for (const [f, v] of [[0.5, e.mid], [0.1, e.lo], [0.9, e.hi]]) expect(quantile(one.net, f)).toBeCloseTo(v, 6)
  expect([one.lost, one.none]).toEqual([e.lost, e.none])
  if (!plan.inst && !plan.instant) { const r = ask(`(D=>D.map((_,i)=>run(D,i)))(daysOf(${s}))`) as { end: string; d0: string; d1: string }[]; expect(one.pass[1]).toBeCloseTo(l.days.slice(0, one.n).filter((d) => { const a = r.find((q) => q.d0 >= d)!; return a.end === 'pass' && Date.parse(a.d1) - Date.parse(d) < 365 * 864e5 }).length / one.n, 9) }
  const three = group([l, l, l], 0)!
  expect(quantile(three.net, 0.5)).toBeCloseTo(3 * quantile(one.net, 0.5), 6)
  expect(three.pass[1] + three.pass[2]).toBe(0)
  expect(three.together).toBeCloseTo(one.together, 9)
  expect(quantile(three.cash, 0.95)).toBeCloseTo(3 * quantile(one.cash, 0.95), 6)
})
it('starting apart and other strategies change what happens together', () => {
  const a = openLine(files.a, market, top, 'placeholder-b', job), b = openLine(files.b, market, top, 'placeholder-a', job), sz = b.size({ usual: a.usual!, micros: 3 })!, L = [a.line('3')!, b.line(sz)!], same = group([L[0], L[0]], 0)!, apart = group([L[0], L[0]], 30)!, other = group(L, 0)!
  console.log('size', sz, JSON.stringify({ same, apart, other }, (k, v) => (k === 'net' || k === 'cash' ? [0.1, 0.5, 0.95].map((f) => Math.round(quantile(v, f))) : v)), against(a.trades(), b.trades()))
  expect(other.together).toBeLessThan(same.together)
  expect(apart.together).toBeLessThanOrEqual(same.together)
  expect(against(a.trades(), a.trades()).days).toBe(0)
  const early = { ...L[1], end: '2025-06-30' }, m = group([L[0]], 0, [L[0], early])!
  expect(m.n).toBe(group([L[0], early], 0)!.n)
  expect(m.n).toBeLessThan(same.n)
})
it('losing days are counted by hand', () => {
  const L = (dead: string[], ev: [string, number][], first: 'pass' | 'fail'): Line => ({ s: 'x', sz: '1', start: '2024-01-01', end: '2025-01-01', days: ['2024-01-01'], lives: [{ ev, dead, first, at: '2024-02-01' }] })
  const g = group([L(['2024-02-01', '2024-03-01'], [['2024-01-01', -50], ['2024-04-01', 500]], 'fail'), L(['2024-03-01'], [['2024-01-01', -50], ['2024-03-02', -50]], 'pass')], 0)!
  expect(g).toMatchObject({ n: 1, pass: [0, 1, 0], together: 1, most: 2, net: [350], cash: [150], spent: 150, lost: 0, none: 0 })
  expect(against([[0, 10, 1, 'a'], [100, 110, 1, 'b']], [[5, 7, -1, 'a'], [100, 120, 1, 'b']])).toEqual({ days: 1, share: 0.5 })
})
