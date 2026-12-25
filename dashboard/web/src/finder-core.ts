// One strategy on every prop plan. Each plan gets its own copy of the project's calculations (design/*.js with plan-rules.js), the same ones the other pages use.
import cutRules from './cut-rules.js?raw'
import newsRules from './news-rules.js?raw'
import planRules from './plan-rules.js?raw'
import waysRules from './ways-rules.js?raw'
import { cutFor, planFor, type Plan, type StrategyInfo } from './app'
import { calmSizes, judgedLimit, PLANNED, riskTop } from './own-limit'

/** One size, payout and fee choice in one stretch of years. pass: evaluations passed, or prices earned back. mid, lo, hi: usual, bad (1 in 10) and good 12 months after fees. lost: share of 12 months that lose. */
export type Part = { n: number; years: number; pass: number; p1: number; mid: number; lo: number; hi: number; lost: number; spent: number; /** Accounts bought in 12 months. */ buys: number; days: number | null }
export type Row = { sz: string; pay: 's' | 'c'; fee: 's' | 'n'; /** Winners cut, where both were tried. */ cut?: boolean; parts: (Part | null)[] }
export type Flip = { pass: number; mid: number; lost: number }
export type Files = Record<string, string>
export type Job = { s: string; per: string[]; slip: string; keep: '0' | '1'; deal: '0' | '1'; news: '0' | '1'; /** 'both', the plan finder only: with and without, the better one is kept. */ cut: '0' | '1' | 'both' }

const LINES = ['function daysOf(', 'function capped(', 'function run(', 'var memo={};function sim(', 'if(ne)A=Array', 'const c=e=>A.filter']
/** Reads everything openCalc needs. The trades near news come from the server (news.py). */
export async function loadFiles(s: string): Promise<Files> {
  const text = async (f: string) => {
    const r = await fetch(f)
    if (!r.ok) throw new Error(`The file ${f.replace('/old/', '')} is missing.`)
    return r.text()
  }
  const names = filesOf(s), got = Object.fromEntries(await Promise.all(names.map(async (f) => [f, await text(`/old/design/${f}`)] as const)))
  if (got[names[0]].includes('stops:true')) got[`strategies/${s}/stops.js`] = await text(`/old/design/strategies/${s}/stops.js`)
  ;[got['news.json'], got['ways.json']] = await Promise.all([text(`/api/news?s=${s}`), text(`/api/ways?s=${s}`)])
  return got
}
export const filesOf = (s: string) => ['info.js', 'trades.js'].map((f) => `strategies/${s}/${f}`).concat('log.js', 'funded.js', 'app.js', 'smart.js')
/** The calculations for one plan, without a page around them. */
export function openCalc(files: Files, s: string, plan: Plan, job: Job): (code: string) => unknown {
  // The best-strategy search needs the days of a researched plan's two stages on their own, to share them between choices.
  const shared = planRules.replace('  const kept = {}', '  PARTS = { evalDays, fundDays, of }\n$&')
  if (shared === planRules) throw new Error('plan-rules.js has changed, the plan finder does not know it any more.')
  const app = files['app.js'].split(/\r?\n/), lines = LINES.map((l) => { const x = app.find((t) => t.startsWith(l)); if (!x) throw new Error('design/app.js has changed, the plan finder does not know it any more.'); return x })
  const code = [
    files[`strategies/${s}/info.js`], files[`strategies/${s}/trades.js`], files[`strategies/${s}/stops.js`] ?? '', files['log.js'], files['funded.js'],
    "var isNQ=v=>String(v)[0]=='N',mq=v=>isNQ(v)?10*v.slice(1):+v,RSZ=[],PARTS=null;", ...lines, files['smart.js'].slice(0, files['smart.js'].indexOf('// ---- Panel')), newsRules, job.news === '1' ? `setNews(${files['news.json'] ?? '{}'})` : '', waysRules, `setWays(${files['ways.json'] ?? '{}'})`, cutRules, `setCut(${job.cut === '1'})`, shared,
    plan.rules ? `applyPlan(${JSON.stringify(planFor(plan, job))})` : job.keep === '1' ? 'FUND.idle=Infinity' : '', 'return c=>eval(c)',
  ].join('\n;')
  const none = { getItem: () => null, setItem: () => {} }
  return new Function('location', 'localStorage', code)({ search: `?plan=${plan.rules ? 'ts50' : plan.id}` }, none) as (code: string) => unknown
}
/** Contract sizes worth trying: a dozen steps up to the most the plan allows. */
export function sizesOf(plan: Plan, micro: boolean): string[] {
  const top = Math.max(plan.mnq, 10 * plan.nq), step = plan.inst ? plan.k : 1, all = [1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 150].filter((q) => q * step <= top + 1e-9)
  if (!micro) return Array.from({ length: plan.nq }, (_, i) => `N${i + 1}`)
  return all.map((q) => (q * step <= plan.mnq + 1e-9 ? String(Number((q * step).toFixed(6))) : q % 10 === 0 ? `N${q / 10}` : '')).filter(Boolean)
}
export const PART = `(s=>{const D=daysOf(s);if(D.length<5)return null;const e=econ(s);if(!e.Y.length)return null;const E=D.map((_,i)=>run(D,i)),w=E.filter(a=>a.end=='pass'),L=w.map(a=>a.path.length-1).sort((a,b)=>a-b);
return{n:D.length,years:e.Y.length,pass:w.length/E.length,p1:e.p1,mid:e.mid,lo:e.lo,hi:e.hi,lost:e.lost,spent:e.Y.reduce((t,y)=>t+y.spent,0)/e.Y.length,buys:e.Y.reduce((t,y)=>t+y.evals,0)/e.Y.length,days:L.length?(L[L.length>>1]+L[(L.length-1)>>1])/2:null}})`
export const FLIP = `(s=>{const D=daysOf(s,1);if(D.length<5)return null;const e=econ(s,1),Q=drawDays(D).map(([d,k])=>[d,D[k][1],D[k][2]]);if(!e.Y.length)return null;return{pass:Q.filter((_,i)=>run(Q,i).end=='pass').length/Q.length,mid:e.mid,lost:e.lost}})`
/** Every choice for one plan in the asked stretches of years, and a function for the coin flip of one of them. */
export function scan(files: Files, plan: Plan, micro: boolean, job: Job): { rows: Row[]; flips: Record<string, (Flip | null)[]> } {
  const keys = plan.rules ? Object.keys(plan.rules) : plan.inst ? ['ss'] : ['ss', 'sc', 'ns', 'nc'], rows: Row[] = [], flips: Record<string, (Flip | null)[]> = {}
  const set = (r: Row, per: string) => ({ per, sz: r.sz, slip: job.slip, stop: judgedLimit(plan, r.pay, r.fee), rk: '0', fz: 'same', path: r.pay, fee: r.fee, when: plan.inst ? '1' : 'a' })
  // Without the cut first, so that it wins a tie.
  const plain = openCalc(files, job.s, plan, job.cut === 'both' ? { ...job, cut: '0' } : job)
  const two = job.cut === 'both' && !cutFor(plan, { facts: { hasMfe: plain('HASMFE') } } as StrategyInfo).why
  const calcs = two ? [plain, openCalc(files, job.s, plan, { ...job, cut: '1' })] : [plain]
  for (const [i, ask] of calcs.entries()) {
    const part = ask(PART) as (s: object) => Part | null
    // Where the firm's daily limit ends the account, no size is suggested that usually risks more than the own limit below it.
    const top = riskTop(plan), sizes = Number.isFinite(top) ? calmSizes(sizesOf(plan, micro), top, (ask(PLANNED) as (s: object) => number)({ per: job.per[0], slip: job.slip })) : sizesOf(plan, micro)
    for (const sz of sizes) for (const k of keys) {
      const r: Row = { sz, fee: k[0] as Row['fee'], pay: k[1] as Row['pay'], ...(i ? { cut: true } : {}), parts: [] }
      r.parts = job.per.map((per) => part(set(r, per)))
      if (r.parts[0]) rows.push(r)
    }
  }
  for (const goal of GOALS) {
    const r = best(rows, goal)
    if (!r) continue
    const flip = calcs[r.cut ? 1 : 0](FLIP) as (s: object) => Flip | null
    flips[rowKey(r)] ??= job.per.map((per) => flip(set(r, per)))
  }
  return { rows, flips }
}
export const GOALS = ['money', 'safe'] as const
export type Goal = (typeof GOALS)[number]
export const rowKey = (r: Row) => `${r.sz}|${r.pay}|${r.fee}${r.cut ? '|cut' : ''}`
/** The choice for a goal, looking only at the first stretch of years. The second one is there to check it.
 *  More than one new account a month is not a plan anyone would follow, so those only count when there is nothing else. */
export function best(rows: Row[], goal: Goal): Row | null {
  const score = ({ parts: [p] }: Row) => (goal === 'money' ? [p!.mid] : [-p!.lost, p!.lo])
  const few = rows.filter((r) => r.parts[0]!.buys <= 12)
  return (few.length ? few : rows).reduce<Row | null>((a, b) => {
    if (!a) return b
    const x = score(a), y = score(b), i = x.findIndex((v, k) => Math.abs(v - y[k]) > 1e-9)
    return i >= 0 && y[i] > x[i] ? b : a
  }, null)
}
