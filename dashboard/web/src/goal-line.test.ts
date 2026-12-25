// The moving target against the simulator: a round is passed on the first day the balance is on the line with the minimum days done, never before.
import { expect, it } from 'vitest'
import type { Plan } from './app'
import { goalLine } from './goal-line'
import { page } from './plan-checks'
import { everyStart, ruleSet, withPauses, type Trade } from './prop'
import plans from './plans.test.json'

const BASE = { id: 'ts50', firm: 'Topstep', name: 'Topstep 50K', cap: 50000, nq: 5, mnq: 50, flat: '16:10', goal: 3000, loss: 2000, trail: 1, cons: 0.55, k: 1 } as Plan
const IDS = ['topstep-combine-50k-dll', 'mffu-rapid-eod-50k', 'alpha-zero-50k', 'lucid-pro-50k-dll', 'topstep-static-50k', 'topstep-challenge-1500', 'lucid-direct-50k', 'tradeday-quick-pay-eod-50k']
const all = [BASE, { ...BASE, cons: undefined }, ...IDS.map((id) => (plans as unknown as Plan[]).find((p) => p.id === id)!)]
const rounds = (p: Plan) => ruleSet(p, 's', 's').steps.map((s) => ({ goal: s.profitTargetAmount!, minDays: s.minTradingDays!, share: s.consistency ? s.consistency.maxBestDayProfitPct / 100 : null }))

it('the line is where the simulator passes an account', () => {
  const seen = { pass: 0, fail: 0, open: 0, raised: 0, slow: 0, young: 0, second: 0 }, wrong: string[] = []
  for (const [id, sz] of [['placeholder-a', '3'], ['placeholder-b', '6'], ['placeholder-c', 'N1']]) {
    const ask = page(id)
    const days = withPauses(ask<[string, Trade[]][]>(`daysOf({slip:'0',rk:0,fz:'same',when:'a',per:'B',sz:'${sz}',stop:'0',path:'s',fee:'s'}).map(([d,x])=>[d,x.map(t=>tradeOf(t))])`).map(([d, t]) => ({ d, t })))
    expect(days.every((d) => d.t.length)).toBe(true)
    for (const plan of all) {
      const R = rounds(plan)
      for (const s of everyStart(days, plan)) {
        const { target, stages } = goalLine(s, R, plan.cap), name = `${id} ${plan.id} ${s.d0}`
        seen[s.end]++
        for (const [k, g] of stages.entries()) {
          const last = s.path.length - 1, broke = s.why === 'floor' || s.why === 'daily' ? last : -1
          let first: number | null = null
          for (let i = g.from + 1; i <= g.to; i++) {
            if (first === null && i !== broke && s.path[i] >= target[i] - 1e-6 && i - g.from >= g.minDays) first = i
            if (i > g.from + 1 && target[i] < target[i - 1]) wrong.push(`${name} falls`)
            if (target[i] < g.goal) wrong.push(`${name} under the goal`)
          }
          if (first !== g.passed) wrong.push(`${name} round ${k}: line says ${first}, simulator ${g.passed}`)
          if (g.to > g.from && target[g.to] > g.goal) seen.raised++
          if (g.held === 'consistency' || g.held === 'both') seen.slow++
          if (g.held === 'minimum' || g.held === 'both') seen.young++
          if (k) seen.second++
        }
        if (s.end === 'pass' && stages.filter((g) => g.passed !== null).length !== R.length) wrong.push(`${name} rounds missing`)
      }
    }
  }
  expect(wrong.slice(0, 8)).toEqual([])
  console.log(JSON.stringify(seen))
  for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0)
}, 60000)
