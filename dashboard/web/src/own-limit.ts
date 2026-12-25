// The daily loss limits you can set yourself on a prop account: every $250 up to the plan's maximum drawdown.
import type { Plan, StrategyInfo } from './app'
import { rulesOf } from './prop'

const r6 = (v: number) => Number(v.toFixed(6))
/** $250 apart. Accounts with a drawdown under $1,000 get $50 steps, the smallest a half of it. */
const stepOf = (loss: number) => (loss >= 1000 ? 250 : loss >= 100 ? 50 : loss / 2)
/** From small to large, the drawdown itself last. None where the trades are held overnight: the log cannot say what they were down each day. */
export function ownLimits(plan: Plan, info: Pick<StrategyInfo, 'facts'>): number[] {
  if (!plan.flat && info.facts.held) return []
  const step = stepOf(plan.loss), out = Array.from({ length: Math.ceil(r6(plan.loss / step)) - 1 }, (_, i) => r6((i + 1) * step))
  return [...out, plan.loss]
}
/** A stored or linked limit on this plan. from: the plan it was chosen on; on another one it keeps its share of the drawdown, on the nearest step. */
export function keepLimit(stop: string | undefined, plan: Plan, info: Pick<StrategyInfo, 'facts'>, from = plan): string {
  const v = Number(stop), list = ownLimits(plan, info)
  if (!(v >= 1) || !Number.isFinite(v) || !list.length) return '0'
  if (from !== plan) { const want = (v / from.loss) * plan.loss; return String(list.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a))) }
  // Smart settings also try a half and a quarter of the drawdown, which can lie between two steps.
  return v <= plan.loss ? String(r6(v)) : '0'
}
/** The firm's own daily limit where every stage has one: your own does nothing from there up. */
export function firmLimit(plan: Plan, pay: string, fee: string): number | null {
  const r = rulesOf(plan, pay, fee)
  if (!r?.daily || (r.funded && !r.funded.daily)) return null
  return Math.max(r.daily.amount, r.funded?.daily?.amount ?? 0)
}
/** The firm's daily limit where reaching it ends the account in every case (FTMO Pro), not just the day. */
export function endingLimit(plan: Plan, pay: string, fee: string): number | null {
  const r = rulesOf(plan, pay, fee), hard = [r?.daily, r?.funded?.daily].filter((d) => d?.hard && !d.above).map((d) => d!.amount)
  return hard.length ? Math.min(...hard) : null
}
/** Where such a plan starts: the largest step up to three quarters of the firm's limit, so a bad day ends before the account does. '0' for every other plan. */
export function startLimit(plan: Plan, info: Pick<StrategyInfo, 'facts'>, pay: string, fee: string): string {
  const firm = endingLimit(plan, pay, fee), list = firm ? ownLimits(plan, info).filter((v) => v <= 0.75 * firm + 1e-6) : []
  return String(list.at(-1) ?? 0)
}
/** The own limit Plan finder and Compare calculate a plan with: the one it starts with. Plans traded overnight (Vest) never have one, so the strategy does not matter. */
export const judgedLimit = (plan: Plan, pay: string, fee: string): string => (endingLimit(plan, pay, fee) ? startLimit(plan, { facts: { held: 0 } } as unknown as StrategyInfo, pay, fee) : '0')
/** The most one trade may risk in a suggestion: the own daily limit, where the firm's ends the account (FTMO Pro). No limit on other plans. */
export const riskTop = (plan: Plan, pay = 's', fee = 's'): number => Number(judgedLimit(plan, pay, fee)) || Infinity
/** The usual planned loss of one micro in the period of `s`, for a calculation page. 0 without stops in the log. */
export const PLANNED = '(s=>{if(!HASSTOP)return 0;const v=points(s).flatMap(d=>d[1].map(x=>lossOf(x.t,+s.slip))).sort((a,b)=>a-b);return v.length?v[v.length>>1]:0})'
/** The numbers of contracts whose usual planned loss stays within it. The smallest is always left. */
export const calmSizes = (sizes: string[], top: number, planned: number) => sizes.filter((z, i) => !i || (z[0] === 'N' ? 10 * Number(z.slice(1)) : Number(z)) * planned <= top + 1e-6)
/** The own limit after choosing another plan. One that only came from the old plan goes with it; one you chose keeps its share, unless the firm's would end the account first. */
export function switchLimit(stop: string, plan: Plan, info: Pick<StrategyInfo, 'facts'>, from: Plan, pay: string, fee: string): string {
  const kept = stop === startLimit(from, info, pay, fee) ? '0' : keepLimit(stop, plan, info, from), firm = endingLimit(plan, pay, fee)
  return firm && (kept === '0' || Number(kept) >= firm) ? startLimit(plan, info, pay, fee) : kept
}
/** At most 9 rows for the map on Sizes, from no limit and loose to tight, the one in use always among them. */
export function mapLimits(list: number[], now: string): string[] {
  const every = Math.ceil(list.length / 8), some = list.filter((v, i) => (list.length - 1 - i) % every === 0 || String(v) === now)
  if (now !== '0' && !some.includes(Number(now))) some.push(Number(now))
  return ['0', ...some.sort((a, b) => b - a).map(String)]
}
