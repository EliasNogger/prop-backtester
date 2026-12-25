// One strategy on one prop plan for the Compare page: the size rule and the years of design/build_compare.js, the calculation of any plan from finder-core.
import { openCalc, type Files, type Job } from './finder-core'
import type { Plan } from './app'
import { judgedLimit } from './own-limit'

/** sz the size used. pass, coin: shares of accounts that pass (instant accounts: earn their price back). days, cal: median trading and calendar days to get there. mid, lost: usual 12 months after fees and share of losing ones, null without a price or a full year. */
export type Cell = { sz: string; pass: number; coin: number; days: number | null; cal: number | null; mid: number | null; lost: number | null }
/** win: the calendar years; last: the last day of the longest stretch. */
export type Ask = Omit<Job, 'per'> & { pay: 's' | 'c'; fee: 's' | 'n'; win: [string, string]; last: string }

export const MARKET = 'markets/nq.js'
export const marketDays = (src: string) => new Function(`${src}\nreturn MARKET.map(r=>r[0])`)() as string[]

/** What one micro moves on a usual day of these years, turned into micros for $500, between 1 and 50. Also sets the years every later calculation uses. */
export const USUAL = `(DAYS,a,b)=>{const at=new Map(DAYS.map((d,i)=>[d,i])),u=new Float64Array(DAYS.length),end=DAYS.at(-1);
for(const t of TR){let d=t.d,i=at.get(d);while(i==null&&d<=end){d=dplus(d,1);i=at.get(d)}if(i!=null)u[i]+=t.p*20}
inPer=d=>d>=a&&d<=b;
const n=DAYS.filter(d=>inPer(d)&&d>=TR[0].d&&d<=END_).length,v=[];
DAYS.forEach((d,i)=>{if(inPer(d)&&d>=TR[0].d&&d<=END_&&u[i])v.push(u[i]/10)});
return TR.some(t=>inPer(t.d)&&t.d<=END_)&&n>=20&&v.length?Math.min(50,Math.max(1,500/Math.sqrt(v.reduce((s,x)=>s+x*x,0)/v.length))):null}`
const RUN = `(s,timed)=>{const D=daysOf(s);if(D.length<5)return null;const a=sim(s);let coin;
// A time limit counts calendar days, so there the random days need dates in order (as in the plan finder).
if(timed){const N=daysOf(s,1),R=drawDays(N).map(([d,k])=>[d,N[k][1],N[k][2]]);coin=R.filter((_,i)=>run(R,i).end=='pass').length/R.length}else{const c=sim(s,1);coin=c.pass/c.n}
const e=econ(s);return{pass:a.pass/a.n,coin,days:a.pass?a.days:null,cal:a.pass?a.cal:null,mid:e.Y.length?e.mid:null,lost:e.Y.length?e.lost:null}}`

/** Micros for this plan: the usual size times the plan's loss limit against $2,000, inside what the plan allows. */
export function sizeFor(plan: Plan, usual: number, micro: boolean): string {
  const q = plan.inst ? Number((Math.round(usual) * plan.k).toPrecision(6)) : Math.max(1, Math.round(usual * plan.k))
  const full = () => Math.min(plan.nq, Math.max(1, Math.round(q / 10)))
  if (!micro && !plan.inst) return `N${full()}`
  if (q <= plan.mnq) return String(q)
  return full() * 10 > plan.mnq ? `N${full()}` : String(plan.mnq)
}
export function compareOne(files: Files, market: string[], plan: Plan, job: Ask): Cell | null {
  const ask = openCalc(files, job.s, plan, { ...job, per: ['x'] })
  const usual = (ask(USUAL) as (d: string[], a: string, b: string) => number | null)(market.filter((d) => d <= job.last), ...job.win)
  if (usual === null) return null
  const sz = sizeFor(plan, usual, ask('MICRO') as boolean)
  const s = { per: 'x', sz, slip: job.slip, stop: judgedLimit(plan, job.pay, job.fee), rk: '0', fz: 'same', path: job.pay, fee: job.fee, when: plan.inst ? '1' : 'a' }
  const timed = !!plan.rules && Object.values(plan.rules).some((r) => r.steps.some((x) => x.max))
  const got = (ask(RUN) as (s: object, timed: boolean) => Omit<Cell, 'sz'> | null)(s, timed)
  if (!got) return null
  const num = (v: number | null) => (v === null || !Number.isFinite(v) ? null : v)
  return { ...got, sz, mid: num(got.mid), lost: num(got.lost) }
}
