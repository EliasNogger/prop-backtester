// Floors that rise during a trade: every start day of real plans, recounted minute-order step by step from the trades' own way, without the code of either calculation.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Plan } from './app'
import { page } from './plan-checks'
import plans from './plans.test.json'

const all = (plans as unknown as Plan[]).filter((p) => Object.values(p.rules!).some((r) => r.loss.type === 'intraday' || r.funded?.loss.type === 'intraday'))
type T = { p: number; m: number; mfe: number; q: number; way?: [number, number, number][] }
it('dips left out as too small can never reach a floor', () => {
  for (const p of all) for (const r of Object.values(p.rules!)) for (const l of [r.loss, r.funded?.loss]) if (l?.type === 'intraday') expect(l.amount / (2 * Math.max(p.mnq, 10 * p.nq))).toBeGreaterThan(8)
})
it.each(['placeholder-b', 'placeholder-c', 'placeholder-b'])('%s: a recount by hand gives the same evaluations', (s) => {
  const ask = page(s)
  let fell = 0, seen = 0
  for (const p of all.filter((x) => !x.instant && x.cap === 50000)) {
    const r = Object.values(p.rules!)[0], st = r.steps[0]
    if (r.loss.type !== 'intraday' || r.steps.length > 1 || st.max || r.daily) continue
    ask(`(applyPlan(${JSON.stringify({ ...p, rules: Object.fromEntries(Object.entries(p.rules!).map(([k, x]) => [k, { ...x, idle: null, news: undefined }])) })}),1)`)
    const o = ask<{ D: T[][]; R: [string, number][] }>(`(()=>{const s={slip:'0',rk:0,fz:'same',when:'a',per:'O',sz:'6',stop:'0',path:'s',fee:'s'},D=daysOf(s);return{D:D.map(([,x])=>x.map(x=>({p:x.p,m:x.m,mfe:x.t.mfe,q:x.q,way:x.t.way,off:x.m-x.t.al*x.q*UP}))),R:D.map((_,i)=>run(D,i)).map(a=>[a.end,a.path.length-1])}})()`)
    o.R.forEach(([end, days], i) => {
      let b = 0, top = 0, best = 0, n = 0, got = 'open', dip = false
      const floor = () => Math.max(-r.loss.amount, Math.min(r.loss.lock ?? Infinity, top - r.loss.amount)), dead = (v: number) => v <= floor() + 1e-6
      out: for (let j = i; j < o.D.length; j++) {
        const from = b; n++
        for (const x of o.D[j] as (T & { off: number })[]) {
          if (dead(b + x.m)) { got = 'fail'; break out }
          for (const [h, l] of x.way ?? []) { top = Math.max(top, b + h * 2 * x.q); if (dead(b + Math.max(x.m, l * 2 * x.q + x.off))) { got = 'fail'; dip = true; break out } }
          top = Math.max(top, b + Math.max(0, x.p, x.mfe * 2 * x.q)); b += x.p
          if (dead(b)) { got = 'fail'; break out }
        }
        best = Math.max(best, b - from)
        if (b >= Math.max(st.target, st.cons ? best / st.cons : 0) - 1e-6) { while (n < st.days && ++j < o.D.length) n++; got = n < st.days ? 'open' : 'pass'; break }
      }
      expect([got, n]).toEqual([end, days]); seen++; if (dip) fell++
    })
  }
  console.log(s, 'accounts', seen, 'ended by a dip after a new high', fell)
  expect(seen).toBeGreaterThan(100); expect(fell).toBeGreaterThan(0)
}, 60000)
