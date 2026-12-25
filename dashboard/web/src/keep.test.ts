// The "Quiet weeks" switch: with one tiny trade no account closes for not trading, in both calculations.
import { expect, it } from 'vitest'
import { planFor, type Plan } from './app'
import { page } from './plan-checks'
import { everyStart, monteCarlo, withPauses, type Trade } from './prop'
import plans from './plans.test.json'

it('one tiny trade keeps every account open, in both calculations', () => {
  const ask = page('placeholder-c', true, true), all = plans as unknown as Plan[]
  for (const id of ['mffu-rapid-50k', 'alpha-zero-50k']) {
    const p = all.find((x) => x.id === id)!, open = planFor(p, { keep: '1' }), set = { pay: 's', fee: 's' } as never
    const run = (q: Plan) => {
      ask(`(applyPlan(${JSON.stringify(q)}),1)`)
      const o = ask<{ days: [string, Trade[]][]; ends: string[] }>(`(()=>{const s={slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'3',stop:'0',path:'s',fee:'s'},D=daysOf(s);return{days:D.map(([d,x])=>[d,x.map(t=>tradeOf(t))]),ends:D.map((_,i)=>run(D,i).end)}})()`)
      const days = withPauses(o.days.map(([d, t]) => ({ d, t }))), a = everyStart(days, q)
      expect(a.map((s) => s.end)).toEqual(o.ends)
      return { idle: a.filter((s) => s.why === 'idle').length, pass: a.filter((s) => s.end === 'pass').length, random: monteCarlo(days, q, set, { paths: 500 }).perAttempt.failureBreakdown.inactivity }
    }
    const shut = run(p), kept = run(open)
    expect(shut.idle).toBeGreaterThan(0)
    expect(kept.idle).toBe(0)
    expect(kept.random).toBe(0)
    expect(shut.random).toBeGreaterThan(0)
    expect(kept.pass).toBeGreaterThan(shut.pass)
  }
  expect(planFor(all[0], { keep: '0' })).toBe(all[0])
}, 60000)
