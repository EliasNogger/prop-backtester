import { expect, it } from 'vitest'
import type { Plan, StrategyInfo } from './app'
import { endingLimit, firmLimit, keepLimit, mapLimits, ownLimits, startLimit, switchLimit } from './own-limit'
import { page } from './plan-checks'
import plans from './plans.test.json'

const all = plans as unknown as Plan[], find = (id: string) => all.find((p) => p.id === id)!, day = { facts: { held: false } } as unknown as StrategyInfo
it('every plan: $250 steps up to its drawdown', () => {
  for (const p of all) {
    const l = ownLimits(p, day)
    expect(l.at(-1), p.id).toBe(p.loss)
    expect(new Set(l).size).toBe(l.length)
    if (p.loss >= 1000) expect(l, p.id).toEqual(Array.from({ length: p.loss / 250 }, (_, i) => (i + 1) * 250))
    // What Smart settings can pick must stay chosen.
    for (const v of [p.loss / 2, p.loss / 4]) expect(keepLimit(String(v), p, day), p.id).toBe(String(v))
    expect(mapLimits(l, '0').length).toBeLessThanOrEqual(9)
  }
  expect(ownLimits({ ...find('topstep-combine-50k-dll'), flat: null } as Plan, { facts: { held: true } } as unknown as StrategyInfo)).toEqual([])
})
it('another plan keeps the share, a bad value is dropped', () => {
  const a = find('topstep-combine-50k-dll'), b = find('topstep-combine-150k')
  expect(keepLimit('1000', b, day, a)).toBe('2250')
  expect(['-5', 'x', '0.001', '9000', 'Infinity'].map((v) => keepLimit(v, a, day))).toEqual(['0', '0', '0', '0', '0'])
  expect([firmLimit(a, 's', 's'), firmLimit(b, 's', 's')]).toEqual([1000, null])
})
it('a plan whose daily limit ends the account starts with a lower one of your own', () => {
  const ending = all.filter((p) => endingLimit(p, 's', 's'))
  expect(ending.map((p) => [p.id, endingLimit(p, 's', 's'), startLimit(p, day, 's', 's')])).toEqual([['ftmo-futures-pro-50k', 1000, '750'], ['ftmo-futures-pro-100k', 1500, '1000'], ['ftmo-futures-pro-150k', 2000, '1500']])
  const [a, b] = ending, top = find('topstep-combine-50k-dll'), to = (stop: string, plan: Plan, from: Plan) => switchLimit(stop, plan, day, from, 's', 's')
  // Coming in: none, or one too large to help, becomes the starting one. A smaller one of your own keeps its share.
  expect([to('0', a, top), to('1000', a, top), to('250', a, top)]).toEqual(['750', '750', '250'])
  // Between such plans, and leaving them again.
  expect([to('750', b, a), to('750', top, a), to('500', top, a)]).toEqual(['1000', '0', '250'])
  for (const p of all) if (!ending.includes(p)) expect(to('0', p, top), p.id).toBe('0')
})
it('every limit is really used: days recounted from the trades', () => {
  for (const [s, sz] of [['placeholder-a', '10'], ['placeholder-b', '6']] as const) {
    const ask = page(s), of = (v: number) => ask<[string, number, number][]>(`daysOf({slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'${sz}',stop:'${v}',path:'s',fee:'s'}).map(([d,x])=>[d,x.reduce((a,t)=>a+t.p,0),x.length])`)
    const raw = ask<[string, [number, number][]][]>(`daysOf({slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'${sz}',stop:'0',path:'s',fee:'s'}).map(([d,x])=>[d,x.map(t=>[t.p,t.m])])`)
    let before = Infinity
    for (const v of ownLimits(find('topstep-combine-50k-dll'), day)) {
      let hits = 0
      const want = raw.map(([, x]) => { let sum = 0; for (const [p, m] of x) { if (sum + Math.min(p, m) <= -v + 1e-6) { hits++; return -v } sum += p } return sum })
      of(v).forEach((r, i) => expect(r[1]).toBeCloseTo(want[i], 6))
      expect(hits).toBeLessThanOrEqual(before)
      before = hits
    }
  }
})
