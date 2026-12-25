// Every researched plan, worked out twice: by the simulator (prop.ts) and by the project's own calculation with plan-rules.js.
import { existsSync, readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { expect, it } from 'vitest'
import type { Plan } from './app'
import { everyStart, withPauses, type Trade } from './prop'
import plans from './plans.test.json'

const D = '../../design/', R = (f: string) => readFileSync(D + f, 'utf8'), app = R('app.js').split('\n')
const CODE = ['function daysOf(', 'function capped(', 'function run(', 'var memo={};function sim(', 'if(ne)A=Array', 'const c=e=>A.filter'].map((s) => app.find((l) => l.startsWith(s))!).join('\n')
export function page(id: string, cuts = true, gaps = false) {
  const x = createContext({ console, MessageChannel, localStorage: { getItem: () => null } }), info = R(`strategies/${id}/info.js`)
  for (const f of [`strategies/${id}/info.js`, `strategies/${id}/trades.js`, ...(info.includes('stops:true') ? [`strategies/${id}/stops.js`] : []), 'log.js', 'funded.js']) runInContext(R(f) + (gaps && f.endsWith('trades.js') ? '\nLOG.rows=LOG.rows.filter((r)=>!/-0[78]-/.test(r[1]))' : ''), x)
  const smart = R('smart.js')
  runInContext(`var isNQ=v=>String(v)[0]=='N',mq=v=>isNQ(v)?10*v.slice(1):+v,RSZ=['R250','R500'];${CODE}\n${smart.slice(0, smart.indexOf('// ---- Panel'))}\n${readFileSync('src/news-rules.js', 'utf8')}\n${readFileSync('src/ways-rules.js', 'utf8')}\nsetWays(${existsSync(`../cache/ways/${id}.json`) ? readFileSync(`../cache/ways/${id}.json`, 'utf8') : '{}'});\n${cuts ? readFileSync('src/cut-rules.js', 'utf8') : ''}\n${readFileSync('src/plan-rules.js', 'utf8')}`, x)
  return <T,>(code: string) => JSON.parse(runInContext(`JSON.stringify(${code})`, x) as string) as T
}
const all = plans as unknown as Plan[], BASE = "{slip:'0',rk:0,fz:'same',when:'a'}"
export const everyPlan = (id: string, per: string, sz: string) =>
  it(`${id}, period ${per}, size ${sz}: both calculations agree on every plan`, () => {
    const ask = page(id), wrong: string[] = []
    let n = 0
    for (const p of all) {
      ask(`(applyPlan(${JSON.stringify(p)}),1)`)
      const o = ask<{ days: [string, Trade[]][]; runs: [string, number, number][] }>(`(()=>{const s={...${BASE},per:'${per}',sz:'${sz}',stop:'0',path:'s',fee:'s'},D=daysOf(s);return{days:D.map(([d,x])=>[d,x.map(t=>tradeOf(t))]),runs:D.map((_,i)=>run(D,i)).map(a=>[a.end,a.path.length-1,a.path.at(-1)])}})()`)
      if (o.days.length < 5) continue
      n++
      const a = everyStart(withPauses(o.days.map(([d, t]) => ({ d, t }))), p), bad = a.filter((s, i) => s.end !== o.runs[i][0] || s.days !== o.runs[i][1])
      if (bad.length) wrong.push(`${p.id}: ${bad.length} of ${a.length}, first ${JSON.stringify(bad[0].d0)} ${bad[0].end} ${bad[0].days} against ${o.runs[a.indexOf(bad[0])]}`)
    }
    expect(n).toBeGreaterThan(40)
    expect(wrong).toEqual([])
  }, 120000)
export const oldMoney = () =>
  it('Topstep 50K written as a researched plan gives the old money to the cent', () => {
    const loss = { amount: 2000, type: 'eod', lock: 0 }, funded = { loss, daily: null, idle: { max: 30, unit: 'days' }, scale: [[1500, 2, 20], [2000, 3, 30], [null, 5, 50]], split: 0.9, fee: 30, tiers: null, basis: 'cycle', min: 125, share: 0.5, buffer: 0, wait: 0, first: 0, later: 0, fresh: null, floor: 0, gross: false, most: null, total: null, live: null, dayCap: null, endGross: null }
    const one = (month: number, act: number, more: object) => ({ steps: [{ target: 3000, days: 2, cons: 0.55, max: null }], loss, daily: null, nq: 5, mnq: 50, price: month, monthly: true, act, fixed: null, funded: { ...funded, ...more } })
    const S = { days: 5, dayMin: 150, cons: null, cap: [2000] }, C = { days: 3, dayMin: null, cons: [0.4], cap: [3000] }
    const P = { id: 'ts50x', cap: 50000, nq: 5, mnq: 50, goal: 3000, loss: 2000, k: 1, comm: [3.78, 1.22], rules: { ss: one(49, 149, S), sc: one(49, 149, C), ns: one(95, 0, S), nc: one(95, 0, C) } }
    for (const [id, per, sz] of [['placeholder-a', 'B', '3'], ['placeholder-a', 'B', 'N1'], ['placeholder-b', 'B', 'R500'], ['placeholder-c', 'B', '6']]) {
      const ask = page(id)
      const money = () => ask<unknown[]>(`['s','c'].flatMap(path=>['s','n'].flatMap(fee=>['a','f'].map(when=>{const e=econ({...${BASE},per:'${per}',sz:'${sz}',stop:'500',path,fee,when});return[e.Y.map(y=>Math.round(y.net*100)),e.p1,e.p2,e.days,Math.round(e.avg*100),Math.round(e.all.net*100)]})))`)
      const before = money()
      ask(`(applyPlan(${JSON.stringify(P)}),1)`)
      expect(money()).toEqual(before)
    }
  }, 120000)
