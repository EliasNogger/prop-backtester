// Where the money after fees comes from. Topstep 50K and Vest use the project's own checked calculations (design/funded.js and design/smart.js).
// Another source for other plans goes in here and nowhere else: give the same answers from moneyTerms, moneyOf, yearMoney, logRange and smartSettings.
import { useAsync } from './api'
import { cutFor, useApp, type Period, type Plan, type Settings, type StrategyInfo } from './app'
import { calc, calcSet, loadCalc } from './calc'
import { rulesOf } from './prop'

type Num = number | null
type Choice = { id: string; name: string }
/** What can be chosen for a plan. A list with fewer than two entries is not shown. second: how the simulator's own funded stage differs, null when it is the source itself. */
export type MoneyTerms = { payouts: Choice[]; timing: Choice[]; fees: Choice[]; usual: string; ownFundedSize: boolean; about: string[]; second: string | null; smart: boolean }
/** net: every 12-month stretch after fees. p1 to p3: chance of that many payouts from one account, null when the plan has no such payout. ev: date, dollars. */
export type Money = {
  net: number[]; mid: Num; avg: Num; lo: Num; hi: Num; lost: Num; none: Num; flip: Num
  p1: Num; p2: Num; p3: Num; flip1: Num; days: Num; cal: Num; paid: Num; open: Num
  first: string; end: string; all: { net: number; paid: number; payouts: number; spent: number; bought: number; good: number; low: number }; ev: [string, number][]
}
export type Funded = { fz: string; when: string }
export type Year = { avg: number; pays: number; buys: number; lost: number; fast: number }
/** cut: only where the plan and the log allow cutting winners. pass, days: of the evaluation, share passed and median trading days. */
export type SmartSet = Pick<Settings, 'sz' | 'stop' | 'pay' | 'fee'> & { cut?: Settings['cut'] }
type Chance = { pass: number; days: Num }
export type SmartPick = { title: string; why: string; set: SmartSet; funded: Funded; year: Year; other: Num; chance: Chance }
export type SmartResult = { n: number; now: Year; nowChance: Chance; nowOther: Num; other: string | null; picks: SmartPick[] }

const $ = (v: number) => `$${v.toLocaleString('en-US')}`
/** Topstep 50K and Vest are in the old files, every other plan brings its rules along (plan-rules.js). */
async function researchedTerms(set: Settings, plan: Plan, info: StrategyInfo): Promise<MoneyTerms> {
  if (!plan.priced) throw new Error('The firm shows its prices only at checkout, so money after fees cannot be worked out. The pass chances on the Evaluation page do not need the price.')
  const keys = Object.keys(plan.rules!), r = rulesOf(plan, set.pay, set.fee)!, f = r.funded
  const fee = (k: string) => { const x = plan.rules![k + 's'] ?? r; return `${$(x.price!)}${x.monthly ? ' a month' : ' once'}${x.act ? `, ${$(x.act)} when passed` : ''}` }
  const uses = (i: number) => [...new Set(keys.map((k) => k[i]))].sort().reverse()
  const timing = await calc<[string, string][]>(set, 'OPT.when'), level = f?.scale.map(([v, n, m]) => `${n} ${info.inst.code} or ${m} ${info.inst.micro} ${v === null ? 'above that' : `below ${$(v)} of profit`}`)
  const costs = [...new Set(uses(0).map(fee))]
  return {
    payouts: uses(1).length > 1 ? uses(1).map((k) => ({ id: k, name: k === 'c' ? 'Consistency' : 'Standard' })) : [],
    timing: f?.cap ? timing.map(([id, name]) => ({ id, name })) : [], fees: uses(0).length > 1 ? uses(0).map((k) => ({ id: k, name: fee(k) })) : [], usual: 'a', ownFundedSize: !!f && !plan.instant, smart: true,
    about: [
      ...(costs.length === 1 ? [costs[0]] : []), ...(level && level.length > 1 ? [`contracts once funded: ${level.join(', ')}`] : f && level && (f.scale[0][1] !== r.nq || f.scale[0][2] !== r.mnq) ? [`once funded at most ${f.scale[0][1]} ${info.inst.code} or ${f.scale[0][2]} ${info.inst.micro}`] : []),
      ...(f && f.share >= 1 && !f.buffer ? [`half of the loss limit (${$(f.loss.amount / 2)}) is always left in, otherwise the next loss would end the account`] : []),
    ],
    second: f ? 'It knows only the first payout limit and not the growing contract limits, and news rules only as they are in the evaluation, so expect a rougher number' : null,
  }
}

export async function moneyTerms(set: Settings, plan: Plan, info: StrategyInfo): Promise<MoneyTerms> {
  if (plan.rules) return researchedTerms(set, plan, info)
  const t = await calc<{ when: [string, string][]; fee: [string, string][]; paths: [string, string][]; scale: [Num, number][] }>(set, '({when:OPT.when,fee:OPT.fee,paths:Object.entries(PATHS).map(([k,v])=>[k,v[0]]),scale:FUND.scale.map(([b,n])=>[Number.isFinite(b)?b:null,n])})')
  const list = (a: [string, string][]) => a.map(([id, name]) => ({ id, name })), scale = t.scale.map(([b, n]) => `${n} ${info.inst.code} ${b === null ? 'above that' : `below $${b.toLocaleString('en-US')} of profit`}`).join(', ')
  return {
    payouts: plan.inst ? [] : list(t.paths).reverse(), timing: list(t.when), fees: plan.inst ? [] : list(t.fee), usual: calcSet(set).when, ownFundedSize: !plan.inst, smart: true,
    about: plan.inst ? [] : [`contracts once funded: ${scale}`],
    second: plan.inst ? null : 'It leaves out how the contract limit grows with the balance, so it trades the full size from the first funded day',
  }
}
const extra = (f: Funded) => ({ fz: f.fz, when: f.when })
export async function moneyOf(set: Settings, funded: Funded): Promise<Money> {
  return calc<Money>(set, `((e,z,a)=>({net:e.Y.map(y=>y.net),mid:e.mid,avg:e.Y.reduce((q,y)=>q+y.net,0)/e.Y.length,lo:e.lo,hi:e.hi,lost:e.lost,none:e.none,flip:z.mid,p1:e.p1,p2:PLAN.rules&&Object.values(PLAN.rules)[0].fixed?null:e.p2,p3:PLAN.rules&&Object.values(PLAN.rules)[0].fixed?null:e.p3,flip1:z.p1,days:e.days,cal:e.cal,paid:e.avg,open:e.open,
    first:e.first,end:e.end,all:{net:a.net,paid:a.paid,payouts:a.payouts,spent:a.spent,bought:a.evals,good:a.passed,low:a.low},ev:a.ev.map(([d,v])=>[d,v])}))(econ(s),econ(s,1),econ(s).all)`, extra(funded))
}
/** Only the 12-month numbers, for comparing sizes. The size stays the same once funded. */
export async function yearMoney(set: Settings): Promise<{ mid: Num; lost: Num }> {
  return calc(set, '(e=>({mid:e.mid,lost:e.lost}))(econ(s))')
}
export const hasMoney = (plan: Plan) => !plan.rules || !!plan.priced

/** The whole log rebuilt 400 times: 95% of the pass chances fall between these (range in design/monte.js, which works in short slices). Null: not available for this plan or size. */
export async function logRange(set: Settings, alive = () => true): Promise<[number, number] | null> {
  const w = await loadCalc(set)
  // The old calculation knows only the rules of Topstep 50K and Vest.
  if (w.eval('!!PLAN.rules')) return null
  const range = w.eval('(s,alive)=>{s={...S,...s};return daysOf(s).length<5?null:range(s,alive)}') as (s: object, alive: () => boolean) => Promise<{ lo: number; hi: number } | null> | null
  const g = await range(calcSet(set), alive)
  return g && [g.lo, g.hi]
}

const keyOf = (s: Settings) => JSON.stringify([s.s, s.plan, s.per, s.sz, s.slip, s.stop, s.pay, s.fee, s.keep, s.deal, s.news, s.cut])
export function useMoneyTerms() {
  const { set, plan, info } = useApp()
  return useAsync(`terms|${set.s}|${set.plan}|${set.keep}|${set.deal}|${set.news}|${set.cut}`, () => moneyTerms(set, plan, info))
}
export function useMoney(funded: Funded | null) {
  const { set } = useApp()
  return useAsync(funded && `money|${keyOf(set)}|${JSON.stringify(funded)}`, () => moneyOf(set, funded!))
}
export function useLogRange() {
  const { set } = useApp()
  return useAsync(`range|${JSON.stringify([set.s, set.plan, set.per, set.sz, set.slip, set.stop, set.keep, set.deal, set.news, set.cut])}`, () => logRange(set))
}

type Found = Year & { sz: number | string; fz: number | string; stop: string; path: 's' | 'c'; when: string; fee: 's' | 'n'; cut?: Settings['cut'] }
type Page = Window & {
  search: (per: string, slip: string, tick: (f: number) => void, alive: () => boolean) => Promise<{ n: number; best: Found[]; out: Found[] } | null>
  pickCut: (plain: Found[], cut: Found[]) => { n: number; best: Found[] }
  szKey: (q: number | string) => string; yearOf: (s: object, pay: string) => Year; rest: () => Promise<void>; eval: (code: string) => unknown
}
const GOALS = [['Most money', 'highest average year'], ['Most payouts', 'most a year'], ['Fastest payout', 'shortest wait'], ['Safest', 'fewest losing years'], ['All-rounder', 'good at all four']]
const kept = new Map<string, { n: number; best: Found[] }>()
// The search tries cutting winners both ways, so the switch is not part of this.
export const smartKey = (s: Settings) => JSON.stringify(['both', s.s, s.plan, s.per, s.slip, s.keep, s.deal, s.news])
export const smartKnown = (s: Settings) => kept.has(smartKey(s))
const CHANCE = '(s=>{const a=sim(s);return{pass:a.pass/a.n,days:a.pass?a.days:null}})'
/** The search of design/smart.js, then every pick in another period. Where winners can be cut, every combination is tried with and without, on one calculation page each.
 *  risks: the risk amounts the size menu offers, so every pick can be used. Null: stopped. */
export async function smartSettings(o: { set: Settings; funded: Funded; plan: Plan; info: StrategyInfo; period: Period; risks: string[]; tick: (f: number) => void; alive: () => boolean }): Promise<SmartResult | string | null> {
  const { set, info, period, alive } = o, both = !cutFor(o.plan, info).why
  const open = async (cut: Settings['cut']) => (await loadCalc({ ...set, cut })) as unknown as Page
  const off = await open('0'), on = both ? await open('1') : null, pageOf = (cut?: Settings['cut']) => (cut === '1' && on ? on : off)
  const w = pageOf(set.cut), now = { ...(w.eval('S') as object), ...calcSet(set), ...extra(o.funded) }, years = w.eval('(s=>econ(s).Y.length)') as (s: object) => number
  if (!years(now)) return 'The search needs at least a year of trades.'
  let found = kept.get(smartKey(set))
  if (!found) {
    /** One search on one page, with the risk amounts cut down to those on offer while `then` runs. */
    const offered = async <T,>(p: Page, then: () => Promise<T>) => {
      const all = p.eval('RSZ') as string[]
      p.eval(`RSZ=RSZ.filter(z=>${JSON.stringify(o.risks)}.includes(z))`)
      try { return await then() } finally { p.eval(`RSZ=${JSON.stringify(all)}`) }
    }
    const share = on ? 0.5 : 1, plain = await offered(off, () => off.search(set.per, set.slip, (f) => o.tick(f * share), alive))
    if (!plain) return null
    if (!on) found = plain
    else {
      const picked = await offered(on, async () => { const r = await on.search(set.per, set.slip, (f) => o.tick(0.5 + f * 0.5), alive); return r && on.pickCut(plain.out, r.out) })
      if (!picked) return null
      found = picked
    }
    kept.set(smartKey(set), (found = { n: found.n, best: found.best }))
  }
  // 2020 to 2023 and 2024 to today belong together: each is checked on the other.
  const twin = info.periods.find((p) => p.id === ({ Q: 'J', J: 'Q' } as Record<string, string>)[period.id])
  const free = period.all ? [] : info.periods.filter((p) => !p.all && !p.combo && (p.from! > period.to! || p.to! < period.from!)), op = twin ?? free.find((p) => p.id === info.unseen) ?? free.at(-1)
  const other = op && years({ ...now, per: op.id }) > 0 ? op : null, there = (p: Page, s: object, pay: string) => (other ? p.yearOf({ ...s, per: other.id }, pay).avg : null)
  // An account funded at once has no evaluation to pass.
  const chance = (p: Page, s: object) => (o.plan.inst || o.plan.instant ? { pass: 0, days: null } : (p.eval(CHANCE) as (s: object) => Chance)(s))
  const picks: SmartPick[] = []
  for (const [i, f] of found.best.entries()) {
    const p = pageOf(f.cut), sz = p.szKey(f.sz), fz = f.fz === f.sz ? 'same' : p.szKey(f.fz), pick: SmartSet = { sz, stop: f.stop, pay: f.path, fee: f.fee, ...(on ? { cut: f.cut } : {}) }
    const s = { ...now, sz, stop: f.stop, fee: f.fee, fz, when: f.when }
    picks.push({ title: GOALS[i][0], why: GOALS[i][1], set: pick, funded: { fz, when: f.when }, year: f, other: there(p, s, f.path), chance: chance(p, s) })
    await w.rest()
    if (!alive()) return null
  }
  return { n: found.n, now: w.yearOf(now, set.pay), nowChance: chance(w, now), nowOther: there(w, now, set.pay), other: other?.name ?? null, picks }
}
