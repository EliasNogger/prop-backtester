// The plan finder gives the same numbers as the Evaluation and Payouts pages, for a plan of each kind.
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { planFor, type Plan } from './app'
import { best, filesOf, scan, sizesOf, type Files } from './finder-core'
import { judgedLimit } from './own-limit'
import { page } from './plan-checks'
import plans from './plans.test.json'

const D = '../../design/', s = 'placeholder-a', files: Files = {}, all = plans as unknown as Plan[]
for (const f of [...filesOf(s), `strategies/${s}/stops.js`]) if (existsSync(D + f)) files[f] = readFileSync(D + f, 'utf8')
files['ways.json'] = readFileSync(`../cache/ways/${s}.json`, 'utf8')

it('the finder agrees with the pages', () => {
  const ask = page(s)
  for (const id of ['lucid-flex-50k-no-dll-c50', 'lucid-direct-50k', 'tpt-eod-25k', 'alpha-zero-50k', 'mffu-rapid-50k', 'ftmo-futures-pro-50k', 'ftmo-futures-growth-50k']) for (const deal of ['0', '1'] as const) {
    const plan = all.find((p) => p.id === id)!, job = { s, per: ['B', 'O'], slip: '1', keep: deal, deal, news: '0' as const, cut: '0' as const }, r = scan(files, plan, true, job), row = best(r.rows, 'money')!, stop = id === 'ftmo-futures-pro-50k' ? '750' : '0'
    expect(judgedLimit(plan, row.pay, row.fee), id).toBe(stop)
    ask(`(applyPlan(${JSON.stringify(planFor(plan, job))}),1)`)
    job.per.forEach((per, i) => {
      const o = ask<{ mid: number; lo: number; p1: number; pass: number }>(`(()=>{const s={slip:'1',rk:'0',fz:'same',when:'a',per:'${per}',sz:'${row.sz}',stop:'${stop}',path:'${row.pay}',fee:'${row.fee}'},e=econ(s),D=daysOf(s);return{mid:e.mid,lo:e.lo,p1:e.p1,pass:D.filter((_,i)=>run(D,i).end=='pass').length/D.length}})()`), p = row.parts[i]!
      expect([p.mid, p.lo, p.p1, p.pass].map((v) => v.toFixed(6))).toEqual([o.mid, o.lo, o.p1, o.pass].map((v) => v.toFixed(6)))
    })
  }
}, 60000)
it('try both holds the rows with and without the cut, and keeps a better one', () => {
  const plan = all.find((p) => p.id === 'mffu-rapid-50k')!, job = { s, per: ['B'], slip: '1', keep: '0' as const, deal: '0' as const, news: '0' as const }
  const [off, on, both] = (['0', '1', 'both'] as const).map((cut) => scan(files, plan, true, { ...job, cut }))
  expect(both.rows.map((r) => r.parts)).toEqual([...off.rows, ...on.rows].map((r) => r.parts))
  const mid = (r: typeof off) => best(r.rows, 'money')!.parts[0]!.mid
  expect(mid(both)).toBe(Math.max(mid(off), mid(on)))
}, 60000)
it('sizes stay inside the plan', () => {
  for (const p of all) for (const z of sizesOf(p, true)) expect(z[0] === 'N' ? Number(z.slice(1)) <= p.nq : Number(z) <= p.mnq, `${p.id} ${z}`).toBe(true)
})
it('sale prices only change the price', () => {
  const p = all.find((x) => x.id === 'lucid-pro-50k-dll')!
  expect(planFor(p, { deal: '0' })).toBe(p)
  expect(planFor(p, { deal: '1' }).rules!.ss).toEqual({ ...p.rules!.ss, price: 127 })
})
