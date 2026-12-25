// The trades a prop account really takes and what each makes on it, for the Chart page. Nothing is calculated anew: the days come from the
// calculation page, and the simulator's own rounds are run once more for one account and watched.
import type { Plan } from './app'
import { rulesOf, ruleSet, withPauses, type Day, type Trade } from './prop'
import { resolveSteps, simulateStep } from './propsim/engine/attempt'
import { Rng } from './propsim/engine/rng'
import type { TradeSource } from './propsim/engine/trades'
import { ChallengeSpecSchema } from './propsim/spec/challenge'

export type Why = 'news' | 'day' | 'size' | 'cut' | 'lost' | 'target'
export type Raw = {
  days: [d: string, trades: [n: number, p: number, low: number, high: number, best: number | null, dll: number, own: number, way: NonNullable<Trade[5]>][]][]
  /** Closed before big news: the trade's number, minutes from entry to that exit, and the price. */
  early: [n: number, minutes: number, price: number][]
  out: [n: number, d: string, why: Why][]
}
/** Run in the calculation page with `s` set: the same days the evaluations are made of, with each trade's number, and why the others are missing. */
export const TAKEN = `(()=>{const D=daysOf(s),r=PLAN.rules?Object.values(PLAN.rules)[0].news:null,had=new Map(D.flatMap(([d,x])=>x.map(x=>[x.t.n,x]))),stopped=new Set,out=[],early=[];
for(const t of TR)if(inPer(t.d,s.per)){const x=had.get(t.n);if(!x){out.push([t.n,t.d,r&&!newsTrade(t,r)?'news':stopped.has(t.d)?'day':'size']);continue}if(x.dll)stopped.add(t.d);
if(x.t!==t&&x.t.why=='closed before news'){const at=t.news.filter(([k,e,z])=>r.kinds.includes(k)&&e<-r.min&&z>=-r.min).sort((a,b)=>b[1]-a[1])[0];early.push([t.n,-at[1]-r.min,x.t.xp])}}
return{days:D.map(([d,x])=>[d,x.map(x=>[x.t.n,x.p,Math.min(x.m,x.p,0),highOf(x),CUT?bestOpen(x):null,x.dll?1:0,CUT?ownLow(x):0,PLAN.rules?wayOf(x):[]])]),early,out}})()`

export type Taken = { n: number; d: string; got: number; end?: 'day limit' | 'winner cut' | 'account lost' | 'closed before news' }

export const daysFrom = (raw: Raw): Day[] => withPauses(raw.days.map(([d, x]) => ({ d, t: x.map(([, p, low, high, best, , own, way]): Trade => [p, low, high, best, own, way]) })))

/** The account started on d0: what it took, day by day, and how many trades it left out and why. */
export function accountTrades(raw: Raw, plan: Plan, d0: string) {
  const days = daysFrom(raw), early = new Set(raw.early.map((x) => x[0])), taken: Taken[] = [], left: Partial<Record<Why, number>> = {}
  const miss = (why: Why, n: number) => { if (n) left[why] = (left[why] ?? 0) + n }
  const steps = resolveSteps(ChallengeSpecSchema.parse(ruleSet(plan, 's', 's'))), rng = new Rng(1)
  let at = days.findIndex((x) => x.d === d0), d1 = d0
  if (at < 0) return { taken, left, d1 }
  for (const [k, step] of steps.entries()) {
    const max = plan.instant ? null : rulesOf(plan, 's', 's')?.steps[k].max
    let stop = days.length
    if (max) { stop = at; while (stop < days.length && Date.parse(days[stop].d) < Date.parse(days[at].d) + max * 864e5) stop++ }
    if (stop <= at) break
    let next = at, now = at, i = 0
    const played: { day: number; used: number; balance: number }[] = []
    const source: TradeSource = {
      wholeDay: true,
      reset() {},
      nextDayTradeCount: () => { now = next++; i = 0; return days[now]?.t.length ?? 0 },
      lastPause: () => days[now]?.pause ?? null,
      nextTradeR: () => days[now].t[i++][0],
      lastTradeHigh: () => days[now].t[i - 1][2] ?? 0,
      lastTradeLow: () => days[now].t[i - 1][1],
      lastTradeBest: () => days[now].t[i - 1][3] ?? null,
      lastTradeOwnLow: () => days[now].t[i - 1][4] ?? 0,
      lastTradeWay: () => days[now].t[i - 1][5] ?? null,
    }
    const r = simulateStep(step, source, { mode: 'fixed-amount', value: 1 }, rng, plan.cap, stop - at, { peak: plan.cap, maxDrawdown: 0 }, { day: (b) => { played.push({ day: now, used: i, balance: b - plan.cap }) } })
    const level = step.consistencyFraction === null ? 0 : Math.round(step.consistencyFraction * (step.targetBalance - plan.cap) * 100) / 100
    let before = 0
    for (const [j, p] of played.entries()) {
      const [d, all] = raw.days[p.day], lost = !r.passed && j === played.length - 1 && (r.failReason === 'daily-loss' || r.failReason === 'max-loss')
      let made = 0
      for (let q = 0; q < p.used; q++) {
        const [n, usual, , , best, dll] = all[q], last = q === p.used - 1
        // The last trade of the day is the only one the account can have ended otherwise: it gets what the day's balance says.
        const got = last ? p.balance - before - made : usual
        const cut = last && level > 0 && best !== null && best >= level - made - 1e-6
        const end = last && lost ? 'account lost' : cut ? 'winner cut' : dll ? 'day limit' : early.has(n) ? 'closed before news' : undefined
        taken.push({ n, d, got, ...(end ? { end } : {}) })
        made += got
      }
      miss(p.used === 0 ? 'target' : lost ? 'lost' : 'cut', all.length - p.used)
      before = p.balance
      d1 = d
    }
    at += r.daysUsed
    if (!r.passed) break
  }
  for (const [, d, why] of raw.out) if (d >= d0 && d <= d1) miss(why, 1)
  return { taken, left, d1 }
}

const WHY: Record<Why, string> = { size: 'no size fits', day: "after the day's limit", news: 'big news', cut: 'after a winner cut', lost: 'after the account was lost', target: 'target already reached' }
/** "" when the account took everything. */
export function leftOut(left: Partial<Record<Why, number>>) {
  const list = (Object.entries(left) as [Why, number][]).sort((a, b) => b[1] - a[1]), all = list.reduce((a, [, n]) => a + n, 0)
  return all ? `${all.toLocaleString('en-US')} trade${all === 1 ? '' : 's'} of the strategy not taken: ${list.map(([w, n]) => (list.length > 1 ? `${n} ${WHY[w]}` : WHY[w])).join(', ')}.` : ''
}
