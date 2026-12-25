import { expect, it } from 'vitest'
import type { Plan } from './app'
import { page } from './plan-checks'
import plans from './plans.test.json'
import { fees, reason, settle, WHY, type Why } from './payout-why'

const $ = (v: number) => `$${Math.round(v)}`
type Old = { net: number; mid: number; passed: number; bought: number }
// ts50 is the project's own plan, the rest are researched plans of different kinds.
const IDS = ['ts50', 'topstep-combine-50k-dll', 'topstep-static-50k', 'topstep-challenge-1500', 'lucid-pro-50k-dll', 'lucid-direct-50k', 'mffu-rapid-50k', 'alpha-zero-50k', 'ftmo-futures-pro-50k', 'tpt-eod-50k']

it.each([['placeholder-a', 'B', '3'], ['placeholder-b', 'B', 'R500'], ['placeholder-c', 'B', '6']])('%s: the parts add up and the accounts match the money', (id, per, sz) => {
  const ask = page(id), seen: string[] = []
  for (const plan of IDS) {
    if (plan !== 'ts50') ask(`(applyPlan(${JSON.stringify((plans as unknown as Plan[]).find((p) => p.id === plan))}),1)`)
    const s = `const s={slip:'0',rk:0,fz:'same',when:'a',path:'s',fee:'s',stop:'0',per:'${per}',sz:'${sz}'};`
    const w = ask<Why>(`(()=>{${s}return ${WHY}})()`)
    const old = ask<Old>(`(()=>{${s}const e=econ(s),n=e.Y.length,sum=k=>e.Y.reduce((q,y)=>q+y[k],0)/n;return{net:sum('net'),mid:e.mid,passed:sum('passed'),bought:sum('evals')}})()`)
    expect(w.n, plan).toBeGreaterThan(100)
    expect(Object.values(w.money).reduce((a, b) => a + b, 0), plan).toBeCloseTo(old.net, 6)
    expect(w.net - w.money.payout + fees(w), plan).toBeCloseTo(0, 6)
    const ended = w.ev.pass + w.ev.lost + w.ev.idle + w.ev.late + w.ev.open
    if (w.inst) expect(w.fund.paid + w.fund.lost + w.fund.idle + w.fund.open, plan).toBeCloseTo(old.bought, 6)
    else {
      expect(ended, plan).toBeCloseTo(old.bought, 6)
      expect(w.ev.pass, plan).toBeCloseTo(old.passed, 6)
      expect(w.fund.paid + w.fund.lost + w.fund.idle + w.fund.open, plan).toBeLessThanOrEqual(w.ev.pass + 1e-9)
    }
    if (!w.limit) expect(w.ev.late, plan).toBe(0)
    if (!w.idles) expect(w.ev.idle + w.fund.idle, plan).toBe(0)
    const text = reason(w, $, true)
    expect(text, plan).not.toMatch(/NaN|undefined|Infinity/)
    seen.push(`${plan}: net ${$(w.net)} mid ${$(w.mid)} money ${JSON.stringify(Object.values(w.money).map(Math.round))} ev ${JSON.stringify(Object.values(w.ev).map((v) => +v.toFixed(2)))} fund ${JSON.stringify(Object.values(w.fund).map((v) => +v.toFixed(2)))}\n  ${text}`)
  }
  console.log(`${id} ${per} ${sz}\n${seen.join('\n')}`)
}, 60000)

const base: Why = { n: 500, net: -590, mid: -588, months: 5, money: { payout: 0, evaluation: -100, reset: 0, month: -490, activation: 0, account: 0 }, ev: { pass: 0.2, lost: 1, idle: 0, late: 0, open: 1 }, fund: { paid: 0, lost: 0.2, idle: 0, open: 0 }, inst: false, fixed: false, idles: true, limit: false }
const of = (part: Partial<Why>) => reason({ ...base, ...part }, $, true)
const once = { payout: 100, evaluation: -500, reset: 0, month: 0, activation: 0, account: 0 }

it('names the reason the numbers show', () => {
  expect(of({ ev: { pass: 0.2, lost: 0, idle: 0, late: 0, open: 1 } })).toMatch(/^Monthly fees are the main cost.*\$490 of the \$590/)
  expect(of({ months: 9 })).toMatch(/paid for 9.0 months/)
  expect(of({})).toMatch(/^Only 17% of the evaluations/)
  expect(of({ net: 200, mid: 100, money: { ...once, payout: 700 } })).toMatch(/^It earns money: payouts of \$700/)
  expect(of({ net: 200, mid: -300, money: { ...once, payout: 700 } })).toMatch(/median year loses \$300/)
  expect(of({ net: -400, mid: 50, money: once })).toMatch(/median year earns \$50/)
  expect(of({ net: -400, money: once, ev: { pass: 1, lost: 4, idle: 0, late: 0, open: 0 }, fund: { paid: 1, lost: 1, idle: 0, open: 0 } })).toMatch(/Only 20% of the evaluations.*; 80% hit the loss limit/)
  expect(of({ net: -400, money: once, ev: { pass: 1, lost: 1, idle: 3, late: 0, open: 0 }, fund: { paid: 1, lost: 1, idle: 0, open: 0 } })).toMatch(/closed for not trading \(switch Quiet weeks/)
  expect(of({ net: -400, money: once, ev: { pass: 4, lost: 1, idle: 0, late: 0, open: 0 }, fund: { paid: 1, lost: 3, idle: 0, open: 0 } })).toMatch(/75% were lost before a first payout/)
  expect(of({ net: -400, money: once, ev: { pass: 4, lost: 1, idle: 0, late: 0, open: 0 }, fund: { paid: 3, lost: 1, idle: 0, open: 0 } })).toMatch(/^The payouts, \$100/)
  expect(of({ net: 0, money: { ...once, payout: 500 } })).toMatch(/come out even/)
  expect(of({ net: 0, money: { ...once, payout: 0, evaluation: 0 } })).toMatch(/No account is bought/)
})

it('rounds the parts so that they add up', () => {
  const parts = [10.4, -3.4, -2.4, -1.4], out = settle(parts)
  expect(out.reduce((a, b) => a + b, 0)).toBe(Math.round(parts.reduce((a, b) => a + b, 0)))
  expect(settle([1.005, -0.333, -0.333], 0.01).reduce((a, b) => a + b, 0)).toBeCloseTo(0.34, 10)
})
