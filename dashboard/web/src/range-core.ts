// The pass chance as a range: slightly different versions of a strategy and late entries (robust/versions_run.py), each through all rules of the plan with the calculation of finder-core.
import { openCalc, type Files, type Job } from './finder-core'
import type { Plan } from './app'

/** What the server sends. rows: every different trade once. runs: per version its places in rows, as steps. */
export type Versions = { id: string; made: string; end: string; near: number; cols: string[]; w: number; rows: number[][]; news: Record<string, unknown>; /** Per row the deepest fall from a new best: best, low in quarter points, minutes to it. Only loaded for floors that rise during a trade. */ dips?: number[]; guessed: number; runs: Record<string, number[]> }
/** One version on the plan. key: 'log' the dashboard's own trades, 'own' the same rules run again, 'late2' two minutes late, 'v17' other settings. n: trades. days, cal: median trading and calendar days to pass. mid, lost: usual 12 months after fees and the share of losing ones. */
export type Result = { key: string; n: number; pass: number; days: number | null; cal: number | null; mid: number | null; lost: number | null }
export type RangeJob = Omit<Job, 'per'> & { per: string; sz: string; stop: string; pay: 's' | 'c'; fee: 's' | 'n' }

const two = (v: number) => String(v).padStart(2, '0')
const clock = (t: number) => { const m = t % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}` }
const date = (t: number) => new Date(Math.floor(t / 1440) * 864e5).toISOString().slice(0, 10)
/** The versions' trades written the way a strategy's own log is, so that log.js reads them like any other. */
export function asLog(v: Versions, info: string): string {
  const fee = (new Function(`${info}\nreturn INFO.cost?.fee??4.5`)() as number) / 20 - 3.78 / 20, share = v.cols.includes('low')
  // A resting order can end a trade in the minute it began, but none can end before it.
  const rows = v.rows.map(([a, b, s, ep, p, mae, mfe, low], i) => [i + 1, date(a), s, clock(a), ep, date(b), clock(b), Math.round((ep + (p + 3.78 / 20 + 0.5) * s) * 100) / 100, p - fee, mae, mfe, ...(share ? [v.w, low - fee * v.w] : [])])
  return `var LOG=${JSON.stringify({ cols: ['n', 'd', 's', 'et', 'ep', 'xd', 'xt', 'xp', 'p', 'mae', 'mfe', ...(share ? ['w', 'low'] : [])], rows })};`
}
const RUN = `(s=>{const D=daysOf(s);if(D.length<5)return null;const a=sim(s),e=econ(s),num=v=>Number.isFinite(v)?v:null;
return{n:TR.filter(t=>inPer(t.d,s.per)).length,pass:a.pass/a.n,days:a.pass?a.days:null,cal:a.pass?a.cal:null,mid:e.Y.length?num(e.mid):null,lost:e.Y.length?num(e.lost):null}})`
const settings = (plan: Plan, job: RangeJob, per: string, sz: string) => ({ per, sz, slip: job.slip, stop: job.stop, rk: '0', fz: 'same', path: job.pay, fee: job.fee, when: plan.inst ? '1' : 'a' })
/** Only real prices: both the log and its versions end where the versions end. */
const LIMIT = (per: string, end: string) => `var inPer0=inPer;inPer=d=>d<=${JSON.stringify(end)}&&inPer0(d,${JSON.stringify(per)})`

/** sz: the size used. A risk size needs each trade's first stop, which the versions do not have, so they and the log then trade the average size. */
export function openRange(files: Files, v: Versions, plan: Plan, job: RangeJob) {
  const j: Job = { ...job, per: [job.per] }, own = openCalc(files, job.s, plan, j)
  own(LIMIT(job.per, v.end))
  let sz = job.sz
  const first = (z: string) => (own(RUN) as (s: object) => Omit<Result, 'key'> | null)(settings(plan, job, job.per, z))
  let log = first(sz)
  if (sz[0] === 'R') {
    const q = (own(`(s=>{let q=0,n=0;for(const[,x]of daysOf(s))for(const t of x){q+=t.q;n++}return n?q/n:1})`) as (s: object) => number)(settings(plan, job, job.per, sz)), step = plan.inst ? plan.k / 10 : 1, micros = Math.max(1, Math.round(q / step)) * step
    sz = micros > plan.mnq ? `N${Math.max(1, Math.round(micros / 10))}` : String(Number(micros.toPrecision(6)))
    log = first(sz)
  }
  // log.js hands all trades to Math.max at once, which is too many here.
  const MAX = 'Math.max(...TR.map(', S = `strategies/${job.s}/`
  if (!files['log.js'].includes(MAX)) throw new Error('design/log.js has changed, the pass chance range does not know it any more.')
  // All versions in one list also looks like hundreds of trades open at once; which of them are opposite is of no use here and takes long.
  const many = `var most=a=>a.reduce((x,y)=>x>y?x:y);${files['log.js'].replace(MAX, 'most(TR.map(').replace(/^var HEDGED=.*$/m, 'var HEDGED=0;')}`
  const ask = openCalc({ ...files, 'log.js': many, [`${S}trades.js`]: asLog(v, files[`${S}info.js`]), [`${S}stops.js`]: '', 'news.json': '{}', 'ways.json': '{}' }, job.s, plan, j)
  ask(LIMIT(job.per, v.end))
  if (job.news === '1') (ask('(N=>{for(const t of TR)t.news=N[t.n-1]})') as (n: object) => void)(v.news)
  if (v.dips?.length === 3 * v.rows.length) (ask('(N=>{for(const t of TR){const i=3*(t.n-1);if(N[i+2])t.way=[[N[i]/4,N[i+1]/4,N[i+2]]]}})') as (n: number[]) => void)(v.dips)
  // Every version gets its own name for the period, because finished results are kept by their settings.
  const pick = ask(`(()=>{const at=[];TR.forEach(t=>at[t.n]=t);return n=>{TR=n.map(i=>at[i+1]).filter(Boolean)}})()`) as (n: number[]) => void, run = ask(RUN) as (s: object) => Omit<Result, 'key'> | null
  return {
    sz, log: log && { key: 'log', ...log },
    // The versions are stored from nearly unchanged to most changed. Mixed, so that a part of them is already a fair picture.
    keys: Object.keys(v.runs).map((k, i) => [k, k[0] === 'v' ? 100 + ((i * 97) % 331) : i] as const).sort((a, b) => a[1] - b[1]).map(([k]) => k),
    one(key: string): Result | null {
      let k = 0
      pick(v.runs[key].map((d) => (k += d)))
      const r = run(settings(plan, job, key, sz))
      return r && { key, ...r }
    },
  }
}
const at = (a: number[], f: number) => { const k = (a.length - 1) * f, i = Math.floor(k); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (k - i) }
/** The usual range: the middle 80% of the versions. */
export function spread(rows: Result[], of: (r: Result) => number | null) {
  const a = rows.map(of).filter((v): v is number => v !== null).sort((x, y) => x - y)
  return a.length ? { n: a.length, lo: at(a, 0.1), mid: at(a, 0.5), hi: at(a, 0.9) } : null
}
