// Statistics of the $100,000 account's own days and trades, worked out by the functions in design/quant.js.
import { calc } from './calc'
import type { Backtest, Settings } from './app'
import type { LogTrade } from './stat-log'

type Perf = { ann: number; cagr: number; vol: number; sharpe: number; dd: number; t: number; skew: number; kurt: number; ulcer: number }
export type DayStats = {
  p: Perf; q: Perf; reg: { b: number[]; t: number[]; r2: number }; curve: { b: number[]; t: number[] }
  alpha: number; beta: number; ir: number; corr: number; upDays: number | null; downDays: number | null; pv: number; tradeT: number | null
  day20: number; day20avg: number; day100: number; day100avg: number; tail: number | null; link: number | null; won: number; lost: number
  scale: number; same: number[]; sharpes: number[]; falls: number[]; tries: [number, number | null][]
  drops: { from: number; low: number; to: number; dd: number }[]; under: number; mu: number; sd: number; years: { y: string; t: number | null }[]
}
const CODE = `((r,m,tr,on,dates,tries)=>{const n=r.length,p=perf(r),q=perf(m),reg=ols(r,[m]),tm=ols(r,[m,m.map(v=>v*v)]),so=[...r].sort((a,b)=>a-b),k95=Math.floor(n*.05),k99=Math.floor(n*.01),pick=f=>r.map((v,i)=>[v,m[i]]).filter(x=>f(x[1])),share=a=>a.length?mean(a.map(x=>x[0]))/mean(a.map(x=>x[1])):null,traded=on.map(i=>r[i]),scale=q.vol/p.vol,B=boot(r),cut=({E,U,...x})=>x;
let won=0,lost=0,a=0,b=0;for(const t of tr){t>0?(a++,b=0):(b++,a=0);won=Math.max(won,a);lost=Math.max(lost,b)}
return{p:cut(p),q:cut(q),reg:{b:reg.b,t:reg.t,r2:reg.r2},curve:{b:tm.b,t:tm.t},alpha:reg.b[0]*YR,beta:reg.b[1],ir:reg.b[0]/reg.resid*Math.sqrt(YR),corr:corr(r,m),upDays:share(pick(v=>v>0)),downDays:share(pick(v=>v<0)),pv:2*(1-ncdf(Math.abs(p.t))),tradeT:mean(tr)/sdev(tr)*Math.sqrt(tr.length),
day20:so[k95],day20avg:k95?mean(so.slice(0,k95)):so[0],day100:so[k99],day100avg:k99?mean(so.slice(0,k99)):so[0],tail:so[k95]<0?so[n-1-k95]/-so[k95]:null,link:corr(r.slice(1),r.slice(0,-1)),won,lost,scale,same:growth(r.map(v=>v*scale)),sharpes:B.map(x=>x.sharpe).sort((x,y)=>x-y),falls:B.map(x=>-x.dd).sort((x,y)=>x-y),tries:tries.map(N=>[N,deflated(p,n,N)]),
drops:drops(null,p.U).slice(0,5),under:p.U.filter(v=>v<0).length/n,mu:mean(traded),sd:sdev(traded),years:[...new Set(dates.map(d=>d.slice(0,4)))].map(y=>{const x=r.filter((_,i)=>dates[i].startsWith(y)),s=sdev(x);return{y,t:s?mean(x)/s*Math.sqrt(x.length):null}})}})(s.r,s.m,s.tr,s.on,s.dates,s.tries)`

/** The daily returns of the account and of NQ, with the days on which a trade was closed. */
export function days(bt: Backtest, log: LogTrade[]) {
  const S = bt.series, dates = S.dates.slice(1), r = S.daily_return.slice(1).map((v) => v ?? 0)
  const m = dates.map((_, i) => { const a = S.benchmark_equity[i], b = S.benchmark_equity[i + 1]; return a && b ? b / a - 1 : 0 })
  // A trade that closes on a day without a session counts on the next one, as on the server.
  const on = new Set<number>()
  let i = 0
  for (const x of log.map((t) => t.xd).sort()) {
    while (i < dates.length - 1 && dates[i] < x) i++
    on.add(i)
  }
  return { dates, r, m, on: [...on] }
}
export type Days = ReturnType<typeof days>
export const dayStats = (set: Settings, d: Days, log: LogTrade[], tried: number, many: number) =>
  calc<DayStats>(set, CODE, { ...d, tr: log.map((t) => t.pnl / t.before), tries: [...new Set([1, 10, many, 100, tried, 1000])].filter(Boolean).sort((a, b) => a - b) })

/** NQ's volatility and trend over the 20 sessions before each day, as in design/quant.js. Null without market data. */
export const marketBefore = (set: Settings) =>
  calc<[string, number, number][] | null>(set, `HASM?(()=>{const all=(INFO.days?[...MARKET,...INFO.days].sort((a,b)=>a[0]<b[0]?-1:1):MARKET).map(([d,o,c,pc])=>({d,m:pc?c/pc-1:c/o-1}));return all.map((x,i)=>{if(i<20)return null;const w=all.slice(i-20,i).map(q=>q.m);return[x.d,sdev(w)*Math.sqrt(252),w.reduce((s,v)=>s*(1+v),1)-1]}).filter(Boolean)})():null`)

export const entryCuts = (set: Settings) => calc<string[] | null>(set, 'INFO.entryCuts??null')

export type Bucket = { n: number; m: number; lo: number; hi: number; t: number } | null
/** Average result in dollars with its 95% range for every group. `groups`: for each way of grouping, the group number of each trade, or -1. */
export const buckets = (set: Settings, v: number[], groups: number[][]) =>
  calc<Bucket[][]>(set, `s.g.map(g=>{const b=[];g.forEach((k,i)=>{if(k>=0)(b[k]??=[]).push({r:s.v[i]/1e4})});return Array.from(b,x=>x?bucket('',x):null)})`, { v, g: groups })
