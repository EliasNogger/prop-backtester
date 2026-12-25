// The simulator against the project's older calculations (design/app.js), start day by start day.
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import type { Plan } from './app'
import { coinFlip, everyStart, summary, type Day } from './prop'

const D = '../../design/', R = (f: string) => readFileSync(D + f, 'utf8'), app = R('app.js').split('\n')
const line = (s: string) => app.find((l) => l.startsWith(s))!
const CODE = ['function daysOf(', 'function capped(', 'function run(', 'var memo={};function sim(', 'if(ne)A=Array', 'const c=e=>A.filter'].map(line).join('\n')
type Old = { plan: Plan; days: [string, [number, number][]][]; runs: [string, string, number][]; flip: number }
function old(id: string, plan: string, per: string, sz: string, stop: string): Old {
  const x = createContext({ console, localStorage: { getItem: (k: string) => (k === 'design-plan' ? plan : null) } })
  const info = R(`strategies/${id}/info.js`)
  for (const f of [`strategies/${id}/info.js`, `strategies/${id}/trades.js`, ...(info.includes('stops:true') ? [`strategies/${id}/stops.js`] : []), 'log.js', 'funded.js']) runInContext(R(f), x)
  runInContext(`var isNQ=v=>String(v)[0]=='N',mq=v=>isNQ(v)?10*v.slice(1):+v;${CODE}`, x)
  return JSON.parse(runInContext(`(()=>{const s={per:'${per}',sz:'${sz}',slip:'0',stop:'${stop}'},r=sim(s),f=sim(s,1);return JSON.stringify({plan:PLAN,days:daysOf(s).map(([d,q])=>[d,q.map(t=>[t.p,Math.min(t.m,t.p,0)])]),runs:r.A.map(a=>[a.d0,a.end,a.path.length-1]),flip:f.pass/f.n})})()`, x))
}
const CASES = [
  ['placeholder-a', 'ts50', 'B', '3', '0'], ['placeholder-a', 'ts50', 'T', '6', '1000'], ['placeholder-b', 'ts50', 'B', 'R500', '0'], ['placeholder-c', 'ts50', 'B', '4', '500'],
  ['placeholder-a', 'ts50', 'A', '12', '0'], ['placeholder-b', 'vest50000', 'B', '3', '0'], ['placeholder-a', 'vest5000', 'B', '0.3', '100'], ['placeholder-a', 'vest500', 'O', '0.015', '0'],
] as const
describe('evaluations', () => {
  it.each(CASES)('%s on %s, period %s, size %s, daily limit %s', (id, plan, per, sz, stop) => {
    const o = old(id, plan, per, sz, stop), days: Day[] = o.days.map(([d, t]) => ({ d, t }))
    expect(days.length).toBeGreaterThan(50)
    const a = everyStart(days, o.plan)
    expect(a.length).toBe(o.runs.length)
    // The old rules miss a target that is met to the cent but a rounding error (1e-10 dollars) below it. Nothing else may differ.
    const other = a.filter((s, i) => (s.end !== o.runs[i][1] || s.days !== o.runs[i][2]) && !(s.end === 'pass' && Math.abs(s.path.at(-1)! - o.plan.goal) < 1e-6))
    expect(other.map((s) => [s.d0, s.end, s.days])).toEqual([])
    expect(Math.abs(summary(coinFlip(days, o.plan)).pass - o.flip)).toBeLessThan(0.05) // two different random draws
  })
})
