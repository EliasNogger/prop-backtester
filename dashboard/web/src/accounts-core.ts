// Several prop accounts at once, over the real past: what every account does on the same days, taken from the plan's own calculation (slot, run and funded in design/funded.js and plan-rules.js).
import { MARKET, marketDays, sizeFor, USUAL } from './compare-core'
import { openCalc, type Files, type Job } from './finder-core'
import type { Plan } from './app'

/** What one account owner sees from one start: money by date (fees negative) and the days on which an account was lost. first: how the first evaluation ended ('pass' for an instant account: at least one payout). */
export type Life = { ev: [string, number][]; dead: string[]; first: 'pass' | 'fail' | 'open'; at: string }
export type Line = { s: string; sz: string; start: string; end: string; days: string[]; lives: Life[] }
export type AccountsJob = Omit<Job, 'per' | 's'> & { stop: string; pay: 's' | 'c'; fee: 's' | 'n'; from: string; to: string }
/** n: starts looked at. pass: share of starts by how many of the first evaluations passed, from none to all. together: share of 12 months with a day on which every account was lost. most: usual highest number lost on one day.
 *  net, cash: per start, all accounts together. cash: the most that was ever paid in before payouts covered it. none: 12 months without any payout. */
export type Group = { n: number; pass: number[]; together: number; most: number; net: number[]; cash: number[]; spent: number; lost: number; none: number }

const LIVES = `(s=>{const s0=slot;let X=null;slot=(x,i,u)=>{X=x;return s0(x,i,u)};const e=econ(s);slot=s0;if(!X)return null;
const{D,E,F}=X,inst=!!(PLAN.inst||PLAN.instant),run1=i=>E.call?E(i):E[i],first={s:D[0][0],e:D.at(-1)[0]};
return{D:D.map(d=>d[0]),lives:D.map(([d],i)=>{const until=addDays(d,365),r=s0(X,i,until),dead=[];let k=i,f1='open',at='';while(k<D.length&&D[k][0]<until){
if(inst){const f=F(k);if(k==i){f1=f.pays.length&&f.pays[0].d<until?'pass':f.end=='fail'?'fail':'open';at=f1=='pass'?f.pays[0].d:f1=='fail'?D[f.e][0]:''}if(f.end=='open')break;if(f.end=='fail'&&D[f.e][0]<until)dead.push(D[f.e][0]);k=f.e+1;continue}
const a=run1(k),last=k+a.path.length-2,d1=D[Math.min(last,D.length-1)][0];if(k==i&&a.end!='open'&&d1<until){f1=a.end;at=d1}if(a.end=='open'||d1>=until)break;k=last+1;if(a.end!='pass'){dead.push(d1);continue}
if(k>=D.length)break;let f;try{f=F(k)}catch{continue}if(f.end=='open')break;if(f.end=='fail'&&D[f.e][0]<until)dead.push(D[f.e][0]);k=f.e+1}
return{ev:r.ev.map(([x,v])=>[x,v]),dead,first:f1,at}})}})`
/** One strategy with one size on the plan, from every day in these years. usual: what one micro moves on a usual day, turned into micros for $500 (compare-core). */
export function openLine(files: Files, market: string[], plan: Plan, s: string, job: AccountsJob) {
  const ask = openCalc(files, s, plan, { ...job, s, per: ['x'] })
  const usual = (ask(USUAL) as (d: string[], a: string, b: string) => number | null)(market.filter((d) => d <= job.to), job.from, job.to)
  const trades = () => ask('TR.filter(t=>inPer(t.d)).map(t=>[Date.parse(t.d)/6e4+smin(t.et),Date.parse(t.xd)/6e4+smin(t.xt),t.s,t.d])') as [number, number, number, string][]
  return {
    usual, trades,
    /** The usual size for this strategy on the plan, or the one with the same usual day as `like` micros of a strategy with that usual size. */
    size: (like?: { usual: number; micros: number }) => (usual === null ? null : sizeFor(plan, like ? (usual * like.micros) / like.usual / (plan.k || 1) : usual, ask('MICRO') as boolean)),
    line(sz: string): Line | null {
      if (usual === null) return null
      const r = (ask(LIVES) as (s: object) => { D: string[]; lives: Life[] } | null)({ per: 'x', sz, slip: job.slip, stop: job.stop, rk: '0', fz: 'same', path: job.pay, fee: job.fee, when: plan.inst ? '1' : 'a' })
      return r && r.D.length > 4 ? { s, sz, start: r.D[0], end: r.D.at(-1)!, days: r.D, lives: r.lives } : null
    },
  }
}
const plus = (d: string, k: number) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10)
/** Starts every trading day of the first account's strategy. gap: calendar days between one account's start and the next. Every account runs until 12 months after the first one started. all: only starts that these strategies cover too, so that arrangements are compared over the same past. */
export function group(lines: Line[], gap: number, all = lines): Group | null {
  const main = lines[0], end = all.reduce((e, l) => (l.end < e ? l.end : e), main.end), begin = all.reduce((b, l) => (l.start > b ? l.start : b), main.start), N = lines.length
  const at = lines.map(() => 0), pass = Array<number>(N + 1).fill(0), net: number[] = [], cash: number[] = [], most: number[] = []
  let together = 0, spent = 0, none = 0
  for (const d of main.days) {
    if (d < begin) continue
    const until = plus(d, 365)
    if (until > plus(end, 1)) break
    const lives = lines.map((l, j) => { const x = plus(d, j * gap); while (at[j] < l.days.length && l.days[at[j]] < x) at[j]++; return l.lives[at[j]] }).filter(Boolean)
    if (lives.length < N) break
    pass[lives.filter((l) => l.first === 'pass' && l.at < until).length]++
    const ev = lives.flatMap((l) => l.ev).filter(([x]) => x < until).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]))
    let c = 0, low = 0, paid = 0, out = 0
    for (const [, v] of ev) { c += v; low = Math.min(low, c); if (v > 0) paid++; else out -= v }
    const lost = new Map<string, number>()
    for (const l of lives) for (const x of new Set(l.dead)) if (x < until) lost.set(x, (lost.get(x) ?? 0) + 1)
    const top = Math.max(0, ...lost.values())
    net.push(c); cash.push(-low); most.push(top); spent += out; if (top === N) together++; if (!paid) none++
  }
  const n = net.length, sort = (a: number[]) => a.sort((x, y) => x - y)
  if (!n) return null
  return { n, pass: pass.map((v) => v / n), together: together / n, most: quantile(sort(most), 0.5), net: sort(net), cash: sort(cash), spent: spent / n, lost: net.filter((v) => v < 0).length / n, none: none / n }
}
export const quantile = (a: number[], f: number) => { const k = (a.length - 1) * f, i = Math.floor(k); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (k - i) }
type Trade = [number, number, number, string]
/** Days on which one strategy is long while the other is short, as a share of the days with a trade in either. */
export function against(a: Trade[], b: Trade[]) {
  const days = new Set<string>(), all = new Set([...a, ...b].map((t) => t[3]))
  let k = 0
  for (const t of a) { while (k < b.length && b[k][1] <= t[0] - 14400) k++; for (let i = k; i < b.length && b[i][0] < t[1]; i++) if (b[i][2] !== t[2] && b[i][1] > t[0]) days.add(t[3] > b[i][3] ? t[3] : b[i][3]) }
  return all.size ? { days: days.size, share: days.size / all.size } : { days: 0, share: 0 }
}
export { MARKET, marketDays }
