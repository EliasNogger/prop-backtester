// The labels on the Chart page's prop boxes: on every day of every account they add up to the step of the account's balance.
import { expect, it } from 'vitest'
import { accountTrades, daysFrom, TAKEN, type Raw } from './account-trades'
import type { Plan } from './app'
import { page } from './plan-checks'
import plans from './plans.test.json'
import { everyStart } from './prop'

const all = plans as unknown as Plan[]
/** Invented news for every fifth trade: a release some time after the entry, or right at it. The mechanism is tested, not the calendar. */
const NEWS = `TR.forEach((t,i)=>{if(i%5)return;const e=i%10?-30:0,c=[t.ep+10*t.s,t.ep-20*t.s,t.ep+15*t.s];t.news=[['cpi',e,500,c,c],['jobs',e,500,c,c],['ppi',e,500,c,c],['fomc',e,500,c,c]]})`

const CASES: [s: string, plan: string, set: string, cut?: boolean, news?: boolean][] = [
  ['placeholder-b', 'ts50', "sz:'3',stop:'0'"],
  ['placeholder-c', 'topstep-combine-150k', "sz:'10',stop:'750'"],
  ['placeholder-a', 'mffu-rapid-50k', "sz:'10',stop:'0'", true],
  ['placeholder-c', 'alpha-standard-50k', "sz:'R500',stop:'0'"],
  ['placeholder-b', 'tradeday-quick-pay-intraday-25k', "sz:'3',stop:'0'", false, true],
  ['placeholder-a', 'alpha-direct-50k', "sz:'10',stop:'500'"],
]
for (const [s, id, set, cut = false, news = false] of CASES)
  it(`${s} on ${id}, ${set}${cut ? ', winners cut' : ''}${news ? ', news' : ''}: the trades' results are the account's days`, () => {
    const q = page(s), plan = id === 'ts50' ? q<Plan>('FIRMS[0]') : all.find((p) => p.id === id)!
    if (news) q(`(${NEWS},1)`)
    if (id !== 'ts50') q(`(applyPlan(${JSON.stringify(plan)}),1)`)
    if (cut) q('(setCut(true),1)')
    q('(()=>{for(const c of [memo,ecm])for(const k in c)delete c[k];return 1})()')
    const raw = q<Raw>(`(()=>{const s={slip:'0',rk:0,fz:'same',when:'a',path:'s',fee:'s',per:'O',${set}};return ${TAKEN}})()`)
    const days = daysFrom(raw), starts = everyStart(days, plan), wrong: string[] = [], seen = new Set<string>()
    for (const [i0, a] of starts.entries()) {
      const { taken } = accountTrades(raw, plan, a.d0), made = new Map<string, number>()
      for (const t of taken) { made.set(t.d, (made.get(t.d) ?? 0) + t.got); if (t.end) seen.add(t.end) }
      for (let i = 1; i < a.path.length; i++) {
        const fresh = a.rounds?.includes(i - 1), step = a.path[i] - (fresh ? 0 : a.path[i - 1]), d = days[i0 + i - 1].d
        if (Math.abs((made.get(d) ?? 0) - step) > 0.01) wrong.push(`${a.d0} day ${i}: ${made.get(d)} against ${step}`)
        made.delete(d)
      }
      if (made.size) wrong.push(`${a.d0}: trades on days the account does not have: ${[...made.keys()]}`)
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(starts.length).toBeGreaterThan(50)
    if (cut) expect(seen).toContain('winner cut')
    if (+/stop:'(\d+)'/.exec(set)![1]) expect(seen).toContain('day limit')
    if (news) expect([...raw.out.map((x) => x[2]), ...seen]).toContain('closed before news')
  }, 60_000)
