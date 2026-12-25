// A failed evaluation is reset when that is cheaper: by hand on made-up accounts, and counted again on real plans without the code of the calculation.
import { expect, it } from 'vitest'
import type { Plan } from './app'
import { page } from './plan-checks'
import plans from './plans.test.json'

const all = plans as unknown as Plan[], S = "{slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'6',stop:'0',path:'s',fee:'s'}"
const cheaper = all.filter((p) => { const r = Object.values(p.rules!)[0]; return !p.instant && r.price !== null && r.reset !== null && r.reset < r.price })
type Ev = [string, number, string]
/** Evaluations that end on the given days, one after the other: 'f' failed, 'p' passed, 'x' closed for a pause. */
function byHand(rule: object, ends: [last: number, how: 'f' | 'p' | 'x', rounds?: number][], days: string[]): Ev[] {
  const ask = page('placeholder-b'), p = cheaper[0], base = Object.values(p.rules!)[0]
  ask(`(applyPlan(${JSON.stringify({ ...p, rules: { ss: { ...base, act: 0, fixed: 50, sale: undefined, ...rule } } })}),1)`)
  return ask<Ev[]>(`(()=>{const ends=${JSON.stringify(ends)},D=${JSON.stringify(days)}.map(d=>[d,[]]),E=[];let i=0;for(const[l,h,r]of ends){E[i]={end:h=='p'?'pass':'fail',shut:h=='x'||undefined,rounds:Array(r??0).fill(1),path:Array(l-i+2).fill(0)};i=l+1}return slot({D,E,F:()=>null,s:${S}},0,'2030-01-01').ev})()`)
}
const sum = [0, 0]
const month = ['2024-01-02', '2024-01-10', '2024-01-11', '2024-01-30', '2024-01-31', '2024-02-05', '2024-02-06']
const fees = (ev: Ev[]) => ev.filter((x) => x[2] !== 'payout')

it('one price: every failed one is reset, one that was closed or passed is bought again', () => {
  const once = { price: 100, reset: 60, monthly: false, resets: undefined }
  expect(fees(byHand(once, [[0, 'f'], [2, 'f'], [3, 'x'], [4, 'p'], [6, 'f']], month))).toEqual([['2024-01-02', -100, 'evaluation'], ['2024-01-10', -60, 'reset'], ['2024-01-30', -60, 'reset'], ['2024-01-31', -100, 'evaluation'], ['2024-02-05', -100, 'evaluation']])
  expect(fees(byHand({ ...once, reset: 100 }, [[0, 'f'], [6, 'f']], month)).map((x) => x[2])).toEqual(['evaluation', 'evaluation'])
})
it('monthly: a reset early in the month keeps the billing date, late in the month a new account is cheaper', () => {
  const sub = { price: 100, reset: 60, monthly: true, resets: undefined }
  // Jan 10 is 8 of 31 days in: 74% of the month left, worth more than 60. The next bill stays on Feb 2.
  expect(fees(byHand(sub, [[0, 'f'], [6, 'f']], month))).toEqual([['2024-01-02', -100, 'evaluation'], ['2024-01-10', -60, 'reset'], ['2024-02-02', -100, 'month']])
  // Jan 30 is 28 of 31 days in.
  expect(fees(byHand(sub, [[2, 'f'], [6, 'f']], month))).toEqual([['2024-01-02', -100, 'evaluation'], ['2024-01-30', -100, 'evaluation']])
  // The bill of Feb 2 came before the restart: the old month is over.
  expect(fees(byHand(sub, [[4, 'f'], [6, 'f']], month))).toEqual([['2024-01-02', -100, 'evaluation'], ['2024-02-05', -100, 'evaluation']])
})
it('counted resets run out, and are for the first round only', () => {
  const two = { price: 10, reset: 0, monthly: false, resets: 2 }
  expect(fees(byHand(two, [[0, 'f'], [1, 'f'], [2, 'f'], [3, 'f'], [6, 'f']], month)).map((x) => x[1] || 0)).toEqual([-10, 0, 0, -10, 0])
  expect(fees(byHand(two, [[0, 'f', 1], [6, 'f']], month)).map((x) => x[1])).toEqual([-10, -10])
})
it.each(cheaper.map((p) => [p.id, p] as const))('%s: the fees are the same counted again, and lower on average than without resets', (_, p) => {
  const ask = page('placeholder-b'), r = p.rules!.ss ?? Object.values(p.rules!)[0], key = Object.keys(p.rules!).includes('ss') ? "'s'" : `'${Object.keys(p.rules!)[0][1]}'`
  const of = (reset: number | null) => {
    ask(`(applyPlan(${JSON.stringify({ ...p, rules: Object.fromEntries(Object.entries(p.rules!).map(([k, x]) => [k, { ...x, reset }])) })}),1)`)
    return ask<{ net: number; evals: number; ev: Ev[] }[]>(`econ({...${S},path:${key}}).Y.filter((_,i)=>i%9==0).map(y=>({net:y.net,evals:y.evals,ev:y.ev}))`)
  }
  const now = of(r.reset), before = of(null)
  expect(now.length).toBeGreaterThan(20)
  now.forEach((y, i) => {
    expect(y.evals).toBe(before[i].evals)
    // Monthly: the choice is made without knowing how long the next one lasts, so a single year can come out worse.
    if (!r.monthly) expect(y.net).toBeGreaterThanOrEqual(before[i].net - 1e-6)
    expect(y.ev.filter((x) => x[2] === 'evaluation' || x[2] === 'reset').length).toBe(y.evals)
    for (const [, v, k] of y.ev) { if (k === 'reset') expect(v + r.reset!).toBe(0); if (k === 'evaluation' || k === 'month') expect(-v).toBe(r.price) }
    expect(y.ev.filter((x) => x[2] === 'payout')).toEqual(before[i].ev.filter((x) => x[2] === 'payout'))
  })
  const mean = (a: { net: number }[]) => a.reduce((t, y) => t + y.net, 0) / a.length
  console.log(p.id, r.price, r.reset, 'average year', mean(before).toFixed(0), 'with resets', mean(now).toFixed(0))
  sum[0] += mean(before); sum[1] += mean(now)
  // A monthly reset that is hardly cheaper can cost a little more in the end: the next bill comes sooner.
  expect(mean(now)).toBeGreaterThanOrEqual(mean(before) - (r.monthly ? 0.03 * Math.abs(mean(before)) : 1e-6))
}, 60000)
it('all plans together cost less with resets', () => expect(sum[1]).toBeGreaterThan(sum[0]))
